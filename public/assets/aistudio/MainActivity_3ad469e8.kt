package com.himdad.tv

import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.LiveTv
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import org.json.JSONException
import org.json.JSONArray
import java.io.IOException

private val Ink = Color(0xFF0B1020)
private val Panel = Color(0xFF151D30)
private val PanelSoft = Color(0xFF1D2940)
private val Accent = Color(0xFF22C58B)
private val Muted = Color(0xFF9BA8BC)
private val Error = Color(0xFFFF7B83)

data class Channel(
    val id: String,
    val name: String,
    val category: String,
    val streamUrl: String,
    val logoUrl: String,
)

private data class ChannelLoadResult(
    val channels: List<Channel>,
    val error: String? = null,
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val channelResult = loadChannels()
        val preferences = getSharedPreferences("himdad_tv", MODE_PRIVATE)
        setContent {
            HimdadTheme {
                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                    HimdadApp(
                        channels = channelResult.channels,
                        loadError = channelResult.error,
                        initialFavorites = preferences.getStringSet("favorites", emptySet()).orEmpty(),
                        onFavoritesChanged = { favorites ->
                            preferences.edit().putStringSet("favorites", favorites.toSet()).apply()
                        },
                    )
                }
            }
        }
    }

    private fun loadChannels(): ChannelLoadResult = try {
        val channels = assets.open("channels.json").bufferedReader().use { reader ->
            val array = JSONArray(reader.readText())
            List(array.length()) { index ->
                val item = array.getJSONObject(index)
                Channel(
                    id = item.optString("id", "channel-$index"),
                    name = item.optString("name", "کەناڵ"),
                    category = item.optString("category", "گشتی"),
                    streamUrl = item.optString("streamUrl", ""),
                    logoUrl = item.optString("logoUrl", ""),
                )
            }.filter { it.id.isNotBlank() && it.name.isNotBlank() }
        }
        ChannelLoadResult(channels)
    } catch (error: IOException) {
        Log.e("HimdadTV", "Could not read channels.json", error)
        ChannelLoadResult(emptyList(), "نەتوانرا فایلەکەی کەناڵەکان بخوێندرێتەوە.")
    } catch (error: JSONException) {
        Log.e("HimdadTV", "Invalid channels.json", error)
        ChannelLoadResult(emptyList(), "فایلی channels.json دروست نییە؛ تکایە پێکهاتەی JSON بپشکنە.")
    }
}

@Composable
private fun HimdadTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Accent,
            onPrimary = Ink,
            background = Ink,
            surface = Panel,
            onSurface = Color(0xFFF4F7FB),
            secondary = Color(0xFF70A7FF),
        ),
        content = content,
    )
}

@Composable
private fun HimdadApp(
    channels: List<Channel>,
    loadError: String?,
    initialFavorites: Set<String>,
    onFavoritesChanged: (Set<String>) -> Unit,
) {
    var selectedChannel by remember { mutableStateOf<Channel?>(null) }
    var favorites by remember { mutableStateOf(initialFavorites.toSet()) }

    BackHandler(enabled = selectedChannel != null) { selectedChannel = null }

    if (selectedChannel != null) {
        PlayerScreen(
            channel = selectedChannel!!,
            onBack = { selectedChannel = null },
        )
    } else {
        ChannelHome(
            channels = channels,
            loadError = loadError,
            favorites = favorites,
            onFavorite = { channel ->
                favorites = if (channel.id in favorites) favorites - channel.id else favorites + channel.id
                onFavoritesChanged(favorites)
            },
            onPlay = { channel -> selectedChannel = channel },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChannelHome(
    channels: List<Channel>,
    loadError: String?,
    favorites: Set<String>,
    onFavorite: (Channel) -> Unit,
    onPlay: (Channel) -> Unit,
) {
    var search by rememberSaveable { mutableStateOf("") }
    var selectedCategory by rememberSaveable { mutableStateOf("هەمووی") }
    var favoritesOnly by rememberSaveable { mutableStateOf(false) }

    val categories = listOf("هەمووی") + channels.map { it.category }.distinct()
    val filtered = channels.filter { channel ->
        val matchesSearch = search.isBlank() ||
            channel.name.contains(search.trim(), ignoreCase = true) ||
            channel.category.contains(search.trim(), ignoreCase = true)
        val matchesCategory = selectedCategory == "هەمووی" || channel.category == selectedCategory
        matchesSearch && matchesCategory && (!favoritesOnly || channel.id in favorites)
    }

    Scaffold(
        containerColor = Ink,
        bottomBar = {
            BottomNavigation(
                favoritesOnly = favoritesOnly,
                onHome = { favoritesOnly = false },
                onFavorites = { favoritesOnly = true },
            )
        },
    ) { padding ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .statusBarsPadding(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 14.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column {
                        Text("هیمداد تیڤی", fontSize = 25.sp, fontWeight = FontWeight.Bold)
                        Text("دنیای کەناڵەکان لە یەک شوێندا", color = Muted, fontSize = 13.sp)
                    }
                    Box(
                        modifier = Modifier
                            .size(48.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(Accent.copy(alpha = .14f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(Icons.Default.LiveTv, contentDescription = null, tint = Accent, modifier = Modifier.size(25.dp))
                    }
                }
            }
            item {
                WelcomeCard(channelCount = channels.size, favoritesCount = favorites.size)
            }
            if (loadError != null) {
                item {
                    Text(loadError, color = Error, fontSize = 13.sp, modifier = Modifier.fillMaxWidth())
                }
            }
            item {
                SearchField(value = search, onValueChange = { search = it })
            }
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(if (favoritesOnly) "کەناڵە دڵخوازەکان" else "پۆلەکان", fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        categories.take(5).forEach { category ->
                            FilterChip(
                                selected = selectedCategory == category,
                                onClick = { selectedCategory = category },
                                label = { Text(category) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = Accent,
                                    selectedLabelColor = Ink,
                                    containerColor = Panel,
                                    labelColor = Muted,
                                ),
                                border = null,
                            )
                        }
                    }
                }
            }
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(if (favoritesOnly) "دڵخوازەکان" else "کەناڵەکان", fontSize = 18.sp, fontWeight = FontWeight.Bold)
                    Text("${filtered.size} کەناڵ", color = Muted, fontSize = 13.sp)
                }
            }
            if (filtered.isEmpty()) {
                item { EmptyState(favoritesOnly = favoritesOnly, search = search) }
            } else {
                items(filtered, key = { it.id }) { channel ->
                    ChannelCard(
                        channel = channel,
                        favorite = channel.id in favorites,
                        onFavorite = { onFavorite(channel) },
                        onPlay = { if (channel.streamUrl.isNotBlank()) onPlay(channel) },
                    )
                }
            }
        }
    }
}

@Composable
private fun WelcomeCard(channelCount: Int, favoritesCount: Int) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(24.dp))
            .background(Brush.linearGradient(listOf(Color(0xFF165B55), Color(0xFF17283D), Color(0xFF243451))))
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(Accent))
            Text("پەخشی ڕاستەوخۆ", color = Color(0xFFB7F5DD), fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
        Text("بینینی دڵخوازەکانت\nبە ئاسانی", fontSize = 23.sp, lineHeight = 31.sp, fontWeight = FontWeight.Bold)
        Text("$channelCount کەناڵ  •  $favoritesCount دڵخواز", color = Color(0xFFD4DCE9), fontSize = 13.sp)
    }
}

@Composable
private fun SearchField(value: String, onValueChange: (String) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Panel)
            .padding(horizontal = 15.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Default.Search, contentDescription = "گەڕان", tint = Muted)
        Spacer(Modifier.width(10.dp))
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            singleLine = true,
            textStyle = MaterialTheme.typography.bodyMedium.copy(color = Color.White),
            modifier = Modifier.weight(1f),
            decorationBox = { inner ->
                if (value.isEmpty()) Text("گەڕان بە ناو یان پۆل...", color = Muted, fontSize = 14.sp)
                inner()
            },
        )
    }
}

@Composable
private fun ChannelCard(
    channel: Channel,
    favorite: Boolean,
    onFavorite: () -> Unit,
    onPlay: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(Panel)
            .clickable(enabled = channel.streamUrl.isNotBlank(), onClick = onPlay)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(13.dp),
    ) {
        Box(
            modifier = Modifier
                .size(58.dp)
                .clip(RoundedCornerShape(17.dp))
                .background(PanelSoft),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Default.LiveTv, contentDescription = null, tint = Accent, modifier = Modifier.size(28.dp))
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(channel.name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(channel.category, fontSize = 12.sp, color = Muted)
            if (channel.streamUrl.isBlank()) {
                Text("لەم کاتەدا پەخشی بەردەست نییە", fontSize = 11.sp, color = Muted)
            }
        }
        if (channel.streamUrl.isNotBlank()) {
            Icon(Icons.Default.PlayArrow, contentDescription = "پەخشکردن", tint = Accent)
        }
        IconButton(onClick = onFavorite) {
            Icon(
                if (favorite) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                contentDescription = if (favorite) "لابردن لە دڵخوازەکان" else "زیادکردن بۆ دڵخوازەکان",
                tint = if (favorite) Color(0xFFFF7185) else Muted,
            )
        }
    }
}

@Composable
private fun EmptyState(favoritesOnly: Boolean, search: String) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(Panel)
            .padding(26.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Default.LiveTv, contentDescription = null, tint = Muted, modifier = Modifier.size(32.dp))
        Text(
            when {
                favoritesOnly -> "هێشتا هیچ کەناڵێکت دڵخواز نەکردووە"
                search.isNotBlank() -> "هیچ کەناڵێک نەدۆزرایەوە"
                else -> "هیچ کەناڵێک زیاد نەکراوە"
            },
            color = Muted,
            fontSize = 13.sp,
        )
        if (!favoritesOnly && search.isBlank()) {
            Text("بۆ زیادکردنی کەناڵ، channels.json نوێ بکەرەوە.", color = Muted, fontSize = 11.sp)
        }
    }
}

@Composable
private fun BottomNavigation(favoritesOnly: Boolean, onHome: () -> Unit, onFavorites: () -> Unit) {
    Surface(color = Panel, shadowElevation = 12.dp) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 26.dp, vertical = 8.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            AssistChip(
                onClick = onHome,
                label = { Text("سەرەکی") },
                leadingIcon = { Icon(Icons.Default.LiveTv, null, modifier = Modifier.size(18.dp)) },
                colors = AssistChipDefaults.assistChipColors(
                    containerColor = if (!favoritesOnly) Accent.copy(alpha = .15f) else Panel,
                    labelColor = if (!favoritesOnly) Accent else Muted,
                    leadingIconContentColor = if (!favoritesOnly) Accent else Muted,
                ),
                border = null,
            )
            AssistChip(
                onClick = onFavorites,
                label = { Text("دڵخوازەکان") },
                leadingIcon = { Icon(Icons.Default.Favorite, null, modifier = Modifier.size(18.dp)) },
                colors = AssistChipDefaults.assistChipColors(
                    containerColor = if (favoritesOnly) Accent.copy(alpha = .15f) else Panel,
                    labelColor = if (favoritesOnly) Accent else Muted,
                    leadingIconContentColor = if (favoritesOnly) Accent else Muted,
                ),
                border = null,
            )
        }
    }
}

@Composable
private fun PlayerScreen(channel: Channel, onBack: () -> Unit) {
    val context = LocalContext.current
    var playbackError by remember(channel.id) { mutableStateOf<String?>(null) }
    var isBuffering by remember(channel.id) { mutableStateOf(true) }
    val player = remember(channel.id) {
        ExoPlayer.Builder(context).build().apply {
            setMediaItem(MediaItem.fromUri(channel.streamUrl))
            prepare()
            playWhenReady = true
            addListener(object : Player.Listener {
                override fun onPlayerError(error: PlaybackException) {
                    playbackError = "پەخشکردنی ئەم کەناڵە سەرکەوتوو نەبوو. بەستەر و پەیوەندی ئینتەرنێت بپشکنە."
                    isBuffering = false
                }

                override fun onPlaybackStateChanged(playbackState: Int) {
                    isBuffering = playbackState == Player.STATE_BUFFERING || playbackState == Player.STATE_IDLE
                    if (playbackState == Player.STATE_READY) playbackError = null
                }
            })
        }
    }

    DisposableEffect(player) {
        onDispose { player.release() }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Ink)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.Default.ArrowBack, contentDescription = "گەڕانەوە", tint = Color.White)
            }
            Column(Modifier.weight(1f)) {
                Text(channel.name, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text("پەخشی ڕاستەوخۆ • ${channel.category}", color = Muted, fontSize = 12.sp)
            }
            Icon(Icons.Default.LiveTv, contentDescription = null, tint = Accent, modifier = Modifier.padding(horizontal = 10.dp))
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .background(Color.Black),
            contentAlignment = Alignment.Center,
        ) {
            AndroidView(
                factory = { viewContext ->
                    PlayerView(viewContext).apply {
                        this.player = player
                        useController = true
                        resizeMode = AspectRatioFrameLayout.RESIZE_MODE_FIT
                    }
                },
                update = { it.player = player },
                modifier = Modifier.fillMaxSize(),
            )
            if (isBuffering && playbackError == null) {
                CircularProgressIndicator(color = Accent, modifier = Modifier.size(38.dp), strokeWidth = 3.dp)
            }
        }

        Column(
            modifier = Modifier.fillMaxWidth().padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(channel.name, fontSize = 21.sp, fontWeight = FontWeight.Bold)
            Text(channel.category, color = Muted, fontSize = 13.sp)
            if (playbackError != null) {
                Row(
                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Error.copy(alpha = .12f)).padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(playbackError.orEmpty(), color = Error, fontSize = 13.sp, modifier = Modifier.weight(1f))
                    IconButton(onClick = {
                        playbackError = null
                        player.seekToDefaultPosition()
                        player.prepare()
                        player.play()
                    }) {
                        Icon(Icons.Default.Refresh, contentDescription = "دووبارە هەوڵدان", tint = Error)
                    }
                }
            } else {
                Text("ئەگەر پەخش نەکرا، دڵنیابە بەستەرەکە کارا و ڕێپێدراوە.", color = Muted, fontSize = 12.sp)
            }
        }
    }
}
