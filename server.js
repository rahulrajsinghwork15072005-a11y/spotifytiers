import 'dotenv/config';
import express from 'express';
import axios from 'axios';
import session from 'express-session';
import { stringify } from 'querystring';
import { fileURLToPath } from 'url';
import path from 'path';
import cors from 'cors';
import SpotifyWebApi from 'spotify-web-api-node';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

const SPOTIFY_CONFIG = {
  clientId: process.env.SPOTIFY_CLIENT_ID,
  clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
  redirectUri: process.env.REDIRECT_URI || 'http://localhost:3000/callback',
  scope: 'user-read-private user-read-email playlist-modify-public playlist-modify-private'
};

// Middleware
app.use(cors({
  origin: 'http://localhost:3000',
  credentials: true
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'your-session-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    maxAge: 24 * 60 * 60 * 1000
  }
}));

// Auth Routes
app.get('/auth/spotify', (req, res) => {
  const state = generateRandomString(16);
  req.session.state = state;
  
  const authParams = new URLSearchParams({
    response_type: 'code',
    client_id: SPOTIFY_CONFIG.clientId,
    scope: SPOTIFY_CONFIG.scope,
    redirect_uri: SPOTIFY_CONFIG.redirectUri,
    state: state,
    show_dialog: true
  });

  res.redirect(`https://accounts.spotify.com/authorize?${authParams}`);
});

app.get('/callback', async (req, res) => {
  try {
    const { code, state, error } = req.query;
    if (error) throw new Error(`Spotify error: ${error}`);
    if (state !== req.session.state) throw new Error('State mismatch');

    const authHeader = Buffer.from(`${SPOTIFY_CONFIG.clientId}:${SPOTIFY_CONFIG.clientSecret}`).toString('base64');
    
    const { data } = await axios.post('https://accounts.spotify.com/api/token', stringify({
      grant_type: 'authorization_code',
      code,
      redirect_uri: SPOTIFY_CONFIG.redirectUri
    }), {
      headers: {
        'Authorization': `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      }
    });

    req.session.tokens = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (data.expires_in * 1000)
    };
    
    res.redirect('/');
  } catch (error) {
    console.error('Authentication error:', error);
    res.redirect(`/?error=${encodeURIComponent(error.message)}`);
  }
});

app.get('/auth/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

// Auth middleware
const withAuth = async (req, res, next) => {
  if (!req.session.tokens) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // Refresh token if expired
  if (Date.now() > req.session.tokens.expiresAt) {
    try {
      const authHeader = Buffer.from(`${SPOTIFY_CONFIG.clientId}:${SPOTIFY_CONFIG.clientSecret}`).toString('base64');
      const { data } = await axios.post('https://accounts.spotify.com/api/token', stringify({
        grant_type: 'refresh_token',
        refresh_token: req.session.tokens.refreshToken
      }), {
        headers: {
          'Authorization': `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        }
      });
      
      req.session.tokens = {
        ...req.session.tokens,
        accessToken: data.access_token,
        expiresAt: Date.now() + (data.expires_in * 1000)
      };
    } catch (error) {
      console.error('Token refresh failed:', error);
      return res.status(401).json({ error: 'Token refresh failed' });
    }
  }
  
  next();
};

// API Routes
app.get('/api/me', withAuth, async (req, res) => {
  try {
    const { data } = await axios.get('https://api.spotify.com/v1/me', {
      headers: { 'Authorization': `Bearer ${req.session.tokens.accessToken}` }
    });
    res.json(data);
  } catch (error) {
    console.error('Failed to fetch user profile:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/search', withAuth, async (req, res) => {
  try {
    const { q, type = 'track' } = req.query;
    const spotifyApi = new SpotifyWebApi({
      accessToken: req.session.tokens.accessToken
    });

    const data = await spotifyApi.search(q, type.split(','), { limit: 20 });
    
    const tracks = data.body.tracks?.items.map(track => ({
      id: track.id,
      uri: track.uri,
      name: track.name,
      artists: track.artists.map(artist => ({
        id: artist.id,
        name: artist.name
      })),
      album: {
        id: track.album.id,
        name: track.album.name,
        images: track.album.images
      },
      duration_ms: track.duration_ms,
      preview_url: track.preview_url
    })) || [];

    const albums = data.body.albums?.items.map(album => ({
      id: album.id,
      name: album.name,
      artists: album.artists,
      images: album.images,
      release_date: album.release_date,
      total_tracks: album.total_tracks
    })) || [];

    const playlists = data.body.playlists?.items.map(playlist => ({
      id: playlist.id,
      name: playlist.name,
      description: playlist.description,
      images: playlist.images,
      owner: playlist.owner,
      tracks: playlist.tracks
    })) || [];

    res.json({ tracks, albums, playlists });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/album-tracks', withAuth, async (req, res) => {
  try {
    const { album_id } = req.query;
    const spotifyApi = new SpotifyWebApi({
      accessToken: req.session.tokens.accessToken
    });

    const tracksData = await spotifyApi.getAlbumTracks(album_id, { limit: 50 });
    const albumData = await spotifyApi.getAlbum(album_id);

    const tracks = tracksData.body.items.map(track => ({
      id: track.id,
      uri: track.uri,
      name: track.name,
      artists: track.artists.map(artist => ({
        id: artist.id,
        name: artist.name
      })),
      album: {
        id: albumData.body.id,
        name: albumData.body.name,
        images: albumData.body.images
      },
      duration_ms: track.duration_ms,
      track_number: track.track_number
    }));

    res.json(tracks);
  } catch (error) {
    console.error('Album tracks error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/playlists/:id/tracks', withAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const spotifyApi = new SpotifyWebApi({
      accessToken: req.session.tokens.accessToken
    });

    let allTracks = [];
    let offset = 0;
    const limit = 100;
    let hasMore = true;
    const maxTracks = 2000; // Safety limit

    while (hasMore && allTracks.length < maxTracks) {
      const data = await spotifyApi.getPlaylistTracks(id, { 
        limit: limit,
        offset: offset
      });
      
      // If no tracks returned, break
      if (!data.body.items || data.body.items.length === 0) {
        break;
      }
      
      const tracks = data.body.items
        .filter(item => item.track && item.track.type === 'track') // Only include actual tracks
        .map(item => ({
          id: item.track.id,
          uri: item.track.uri,
          name: item.track.name,
          artists: item.track.artists.map(artist => ({
            id: artist.id,
            name: artist.name
          })),
          album: {
            id: item.track.album?.id,
            name: item.track.album?.name,
            images: item.track.album?.images
          },
          duration_ms: item.track.duration_ms,
          added_at: item.added_at
        }));

      allTracks = allTracks.concat(tracks);
      
      // Check if there are more tracks to fetch
      hasMore = data.body.next !== null;
      offset += limit;
      
      // Small delay to avoid rate limiting
      if (hasMore) {
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    }

    console.log(`Fetched ${allTracks.length} tracks from playlist ${id}`);
    res.json(allTracks);
  } catch (error) {
    console.error('Playlist tracks error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/my-playlists', withAuth, async (req, res) => {
  try {
    const spotifyApi = new SpotifyWebApi({
      accessToken: req.session.tokens.accessToken
    });

    let allPlaylists = [];
    let offset = 0;
    const limit = 50;
    let hasMore = true;

    while (hasMore) {
      const data = await spotifyApi.getUserPlaylists({ limit, offset });
      
      if (!data.body.items || data.body.items.length === 0) {
        break;
      }
      
      const playlists = data.body.items.map(playlist => ({
        id: playlist.id,
        name: playlist.name,
        description: playlist.description,
        images: playlist.images,
        owner: playlist.owner,
        tracks: playlist.tracks,
        public: playlist.public
      }));

      allPlaylists = allPlaylists.concat(playlists);
      hasMore = data.body.next !== null;
      offset += limit;
    }

    res.json(allPlaylists);
  } catch (error) {
    console.error('My playlists error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/create-playlist', withAuth, async (req, res) => {
  try {
    const { name, description, uris, public: isPublic } = req.body;
    
    console.log(`Creating playlist: ${name}`);
    console.log(`Number of tracks to add: ${uris?.length || 0}`);
    
    if (!name || name.trim() === '') {
      return res.status(400).json({ error: 'Playlist name is required' });
    }

    const spotifyApi = new SpotifyWebApi({
      accessToken: req.session.tokens.accessToken
    });

    // Get user info
    const me = await spotifyApi.getMe();
    console.log(`Creating playlist for user: ${me.body.id}`);

    // Create the playlist
    const playlist = await spotifyApi.createPlaylist(me.body.id, {
      name: name.trim(),
      description: (description || `Created by Tierlist App on ${new Date().toLocaleDateString()}`).trim(),
      public: !!isPublic
    });

    console.log(`Playlist created with ID: ${playlist.body.id}`);

    // Add tracks in chunks (Spotify limit: 100 tracks per request)
    if (uris && uris.length > 0) {
      const chunkSize = 100;
      let addedCount = 0;
      let failedChunks = 0;
      
      // Filter out invalid URIs
      const validUris = uris.filter(uri => 
        uri && typeof uri === 'string' && uri.startsWith('spotify:track:')
      );
      
      console.log(`Valid URIs: ${validUris.length} out of ${uris.length}`);
      
      for (let i = 0; i < validUris.length; i += chunkSize) {
        const chunk = validUris.slice(i, i + chunkSize);
        
        try {
          await spotifyApi.addTracksToPlaylist(playlist.body.id, chunk);
          addedCount += chunk.length;
          console.log(`Added ${chunk.length} tracks to playlist ${playlist.body.id}. Total: ${addedCount}`);
          
          // Add a small delay to avoid rate limiting
          if (i + chunkSize < validUris.length) {
            await new Promise(resolve => setTimeout(resolve, 200));
          }
        } catch (chunkError) {
          console.error(`Failed to add chunk ${i}-${i + chunkSize}:`, chunkError);
          failedChunks++;
          // Continue with other chunks even if one fails
        }
      }
      
      console.log(`Successfully added ${addedCount} out of ${validUris.length} tracks to playlist ${playlist.body.id}`);
      
      res.json({
        success: true,
        playlist: playlist.body,
        tracksAdded: addedCount,
        totalTracks: validUris.length,
        failedChunks: failedChunks,
        playlistUrl: `https://open.spotify.com/playlist/${playlist.body.id}`
      });
      
    } else {
      console.log('No tracks to add to playlist');
      res.json({
        success: true,
        playlist: playlist.body,
        tracksAdded: 0,
        totalTracks: 0,
        playlistUrl: `https://open.spotify.com/playlist/${playlist.body.id}`
      });
    }
    
  } catch (error) {
    console.error('Create playlist error:', error);
    
    // More specific error handling
    if (error.statusCode === 429) {
      res.status(429).json({ 
        error: 'Rate limited by Spotify. Please try again in a moment.' 
      });
    } else if (error.statusCode === 401) {
      res.status(401).json({ 
        error: 'Authentication failed. Please log in again.' 
      });
    } else if (error.statusCode === 403) {
      res.status(403).json({ 
        error: 'Permission denied. Cannot create playlist.' 
      });
    } else {
      res.status(500).json({ 
        error: error.message,
        details: 'Failed to create playlist'
      });
    }
  }
});

// Batch create multiple playlists (for tiers)
app.post('/api/create-tier-playlists', withAuth, async (req, res) => {
  try {
    const { tiers } = req.body;
    
    if (!tiers || typeof tiers !== 'object') {
      return res.status(400).json({ error: 'Tiers data is required' });
    }

    console.log(`Creating playlists for ${Object.keys(tiers).length} tiers`);
    
    const results = {};
    const spotifyApi = new SpotifyWebApi({
      accessToken: req.session.tokens.accessToken
    });

    // Get user info once
    const me = await spotifyApi.getMe();
    
    // Process each tier sequentially to avoid rate limiting
    for (const [tierName, tierData] of Object.entries(tiers)) {
      try {
        console.log(`Processing tier: ${tierName} with ${tierData.uris?.length || 0} tracks`);
        
        if (!tierData.uris || tierData.uris.length === 0) {
          results[tierName] = {
            success: false,
            error: 'No tracks provided for this tier'
          };
          continue;
        }

        const playlistName = tierData.name || `Tierlist - ${tierName}`;
        const playlistDescription = tierData.description || 
          `Tierlist ranking: ${tierName}. Created on ${new Date().toLocaleDateString()}`;

        // Create playlist
        const playlist = await spotifyApi.createPlaylist(me.body.id, {
          name: playlistName,
          description: playlistDescription,
          public: !!tierData.public
        });

        // Add tracks in chunks
        const validUris = tierData.uris.filter(uri => 
          uri && typeof uri === 'string' && uri.startsWith('spotify:track:')
        );

        let addedCount = 0;
        const chunkSize = 100;
        
        for (let i = 0; i < validUris.length; i += chunkSize) {
          const chunk = validUris.slice(i, i + chunkSize);
          await spotifyApi.addTracksToPlaylist(playlist.body.id, chunk);
          addedCount += chunk.length;
          
          // Delay between chunks
          if (i + chunkSize < validUris.length) {
            await new Promise(resolve => setTimeout(resolve, 300));
          }
        }

        results[tierName] = {
          success: true,
          playlist: {
            id: playlist.body.id,
            name: playlist.body.name,
            url: `https://open.spotify.com/playlist/${playlist.body.id}`
          },
          tracksAdded: addedCount,
          totalTracks: validUris.length
        };

        console.log(`✅ Created playlist for ${tierName} with ${addedCount} tracks`);

        // Delay between playlist creations
        await new Promise(resolve => setTimeout(resolve, 500));
        
      } catch (tierError) {
        console.error(`❌ Failed to create playlist for ${tierName}:`, tierError);
        results[tierName] = {
          success: false,
          error: tierError.message
        };
      }
    }

    res.json({
      success: true,
      results: results,
      summary: {
        totalTiers: Object.keys(tiers).length,
        successful: Object.values(results).filter(r => r.success).length,
        failed: Object.values(results).filter(r => !r.success).length
      }
    });
    
  } catch (error) {
    console.error('Batch create playlists error:', error);
    res.status(500).json({ 
      error: error.message,
      details: 'Failed to create tier playlists'
    });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Serve frontend
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Utility function
function generateRandomString(length) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

// Error handling middleware
app.use((error, req, res, next) => {
  console.error('Unhandled error:', error);
  res.status(500).json({ 
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? error.message : undefined
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📋 Spotify callback URL: ${SPOTIFY_CONFIG.redirectUri}`);
}).on('error', (err) => {
  console.error('❌ Server error:', err);
  process.exit(1);
});

export default app;