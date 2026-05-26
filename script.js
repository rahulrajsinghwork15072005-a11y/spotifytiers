document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const loginBtn = document.getElementById('spotify-login-btn');
  const logoutBtn = document.getElementById('logout-btn');
  const mainLoginBtn = document.getElementById('main-login-btn');
  const searchInput = document.getElementById('search-input');
  const songResults = document.getElementById('song-results');
  const albumResults = document.getElementById('album-results');
  const playlistResults = document.getElementById('playlist-results');
  const lobby = document.getElementById('lobby');
  const tierList = document.getElementById('tier-list');
  const saveTierlistBtn = document.getElementById('save-tierlist');
  const selectAllLobbyBtn = document.getElementById('select-all-lobby');
  const clearLobbyBtn = document.getElementById('clear-lobby');
  const addTierBtn = document.getElementById('add-tier');
  const userProfileEl = document.getElementById('user-profile');
  const builderContainer = document.querySelector('.builder-container');
  const initialState = document.querySelector('.initial-state');

  // State arrays
  let allTracks = [];
  let allAlbums = [];
  let allPlaylists = [];

  // Initialize
  checkAuthStatus();
  setupEventListeners();
  initializeDragAndDrop();
  createDefaultTiers();

  // --- Authentication ---
  function checkAuthStatus() {
    fetch('/api/me')
      .then(response => {
        if (response.ok) return response.json();
        throw new Error('Not authenticated');
      })
      .then(user => {
        showAuthenticatedUI(user);
        showBuilderUI();
      })
      .catch(() => showUnauthenticatedUI());
  }

  function showAuthenticatedUI(user) {
    document.querySelectorAll('.auth-hidden').forEach(el => el.style.display = 'none');
    document.querySelectorAll('.auth-visible').forEach(el => el.style.display = 'block');
    if (userProfileEl) {
      userProfileEl.innerHTML = `
        <img src="${user.images?.[0]?.url || 'https://via.placeholder.com/80'}" alt="${user.display_name}" class="user-avatar">
        <span>${user.display_name || user.id}</span>
      `;
    }
  }

  function showUnauthenticatedUI() {
    document.querySelectorAll('.auth-hidden').forEach(el => el.style.display = 'block');
    document.querySelectorAll('.auth-visible').forEach(el => el.style.display = 'none');
  }

  function showBuilderUI() {
    if (initialState) initialState.style.display = 'none';
    if (builderContainer) builderContainer.style.display = 'grid';
  }

  // --- Event Listeners ---
  function setupEventListeners() {
    if (loginBtn) loginBtn.addEventListener('click', () => window.location.href = '/auth/spotify');
    if (mainLoginBtn) mainLoginBtn.addEventListener('click', () => window.location.href = '/auth/spotify');
    if (logoutBtn) logoutBtn.addEventListener('click', () => window.location.href = '/auth/logout');

    searchInput.addEventListener('input', debounce(handleSearch, 500));

    if (selectAllLobbyBtn) selectAllLobbyBtn.addEventListener('click', selectAllInLobby);
    if (clearLobbyBtn) clearLobbyBtn.addEventListener('click', clearLobby);

    if (addTierBtn) addTierBtn.addEventListener('click', addNewTier);
    if (saveTierlistBtn) saveTierlistBtn.addEventListener('click', showSaveModal);

    document.getElementById('modal-cancel')?.addEventListener('click', closeModal);
    document.getElementById('save-cancel')?.addEventListener('click', closeSaveModal);
    document.getElementById('save-confirm')?.addEventListener('click', saveAllTiers);

    // Add vinyl animation event listeners
    setupVinylAnimations();

    // Add debug button if needed
    setTimeout(addDebugButton, 1000);
  }

  function addDebugButton() {
    if (!document.getElementById('debug-search-btn')) {
      const debugBtn = document.createElement('button');
      debugBtn.id = 'debug-search-btn';
      debugBtn.className = 'debug-button';
      debugBtn.textContent = 'Debug Search';
      debugBtn.addEventListener('click', debugSearch);
      document.body.appendChild(debugBtn);
    }
  }

  // --- Vinyl Animation Setup ---
  function setupVinylAnimations() {
    document.addEventListener('mouseover', function(e) {
      const track = e.target.closest('.track, .lobby-track, .tier-track');
      if (track && !track.classList.contains('playing')) {
        track.classList.add('playing');
      }
    });

    document.addEventListener('mouseout', function(e) {
      const track = e.target.closest('.track, .lobby-track, .tier-track');
      if (track) {
        track.classList.remove('playing');
      }
    });
  }

  // --- Search Handling ---
  async function handleSearch() {
    const query = searchInput.value.trim();
    if (!query) {
      songResults.innerHTML = '<div class="no-results"><i class="fas fa-search"></i><p>Search for songs</p></div>';
      albumResults.innerHTML = '<div class="no-results"><i class="fas fa-search"></i><p>Search for albums</p></div>';
      playlistResults.innerHTML = '<div class="no-results"><i class="fas fa-search"></i><p>Search for playlists</p></div>';
      return;
    }
    
    try {
      console.log('🔍 Searching for:', query);
      
      // Show loading state
      songResults.innerHTML = '<div class="loading-spinner"><i class="fas fa-spinner fa-spin"></i> Searching songs...</div>';
      albumResults.innerHTML = '<div class="loading-spinner"><i class="fas fa-spinner fa-spin"></i> Searching albums...</div>';
      playlistResults.innerHTML = '<div class="loading-spinner"><i class="fas fa-spinner fa-spin"></i> Searching playlists...</div>';

      // Make separate API calls for each type to ensure we get all results
      const [tracksResponse, albumsResponse, playlistsResponse] = await Promise.all([
        fetch(`/api/search?q=${encodeURIComponent(query)}&type=track`).catch(e => ({ ok: false, error: e })),
        fetch(`/api/search?q=${encodeURIComponent(query)}&type=album`).catch(e => ({ ok: false, error: e })),
        fetch(`/api/search?q=${encodeURIComponent(query)}&type=playlist`).catch(e => ({ ok: false, error: e }))
      ]);

      // Process tracks
      if (tracksResponse.ok) {
        const tracksData = await tracksResponse.json();
        allTracks = tracksData.tracks || [];
        console.log('🎵 Tracks found:', allTracks.length);
      } else {
        console.error('Tracks search failed:', tracksResponse.error);
        allTracks = [];
      }

      // Process albums
      if (albumsResponse.ok) {
        const albumsData = await albumsResponse.json();
        allAlbums = albumsData.albums || [];
        console.log('💿 Albums found:', allAlbums.length, allAlbums);
      } else {
        console.error('Albums search failed:', albumsResponse.error);
        allAlbums = [];
      }

      // Process playlists
      if (playlistsResponse.ok) {
        const playlistsData = await playlistsResponse.json();
        allPlaylists = playlistsData.playlists || [];
        console.log('📋 Playlists found:', allPlaylists.length);
      } else {
        console.error('Playlists search failed:', playlistsResponse.error);
        allPlaylists = [];
      }

      // Render results
      renderSongResults(allTracks);
      renderAlbumResults(allAlbums);
      renderPlaylistResults(allPlaylists);
      
    } catch (error) {
      console.error('❌ Search error:', error);
      showNotification('Failed to search content: ' + error.message, true);
      
      // Reset to empty state on error
      songResults.innerHTML = '<div class="no-results"><i class="fas fa-exclamation-triangle"></i><p>Search failed</p></div>';
      albumResults.innerHTML = '<div class="no-results"><i class="fas fa-exclamation-triangle"></i><p>Search failed</p></div>';
      playlistResults.innerHTML = '<div class="no-results"><i class="fas fa-exclamation-triangle"></i><p>Search failed</p></div>';
    }
  }

  // --- Rendering Functions ---
  function renderSongResults(tracks) {
    songResults.innerHTML = '';
    if (!tracks || tracks.length === 0) {
      songResults.innerHTML = '<div class="no-results"><i class="fas fa-music"></i><p>No songs found</p></div>';
      return;
    }
    tracks.forEach(track => {
      try {
        songResults.appendChild(createTrackElement(track));
      } catch (error) {
        console.error('Error rendering track:', track, error);
      }
    });
  }

  function renderAlbumResults(albums) {
    albumResults.innerHTML = '';
    
    if (!albums || !Array.isArray(albums)) {
      console.error('❌ Invalid albums data:', albums);
      albumResults.innerHTML = '<div class="no-results"><i class="fas fa-exclamation-triangle"></i><p>Error loading albums</p></div>';
      return;
    }
    
    if (albums.length === 0) {
      albumResults.innerHTML = '<div class="no-results"><i class="fas fa-compact-disc"></i><p>No albums found</p></div>';
      return;
    }
    
    console.log('🎨 Rendering albums:', albums.length);
    
    albums.forEach(album => {
      try {
        const albumElement = createAlbumElement(album);
        albumResults.appendChild(albumElement);
      } catch (error) {
        console.error('❌ Error rendering album:', album, error);
      }
    });
  }

  function renderPlaylistResults(playlists) {
    playlistResults.innerHTML = '';
    if (!playlists || playlists.length === 0) {
      playlistResults.innerHTML = '<div class="no-results"><i class="fas fa-list"></i><p>No playlists found</p></div>';
      return;
    }
    playlists.forEach(playlist => {
      try {
        playlistResults.appendChild(createPlaylistElement(playlist));
      } catch (error) {
        console.error('Error rendering playlist:', playlist, error);
      }
    });
  }

  // --- Element Creation Functions ---
  function createTrackElement(track) {
    const element = document.createElement('div');
    element.className = 'track search-result-track';
    element.dataset.id = track.id;
    
    // Safely prepare track data
    const trackData = {
      id: track.id,
      uri: track.uri || `spotify:track:${track.id}`,
      name: track.name || 'Unknown Track',
      artists: track.artists || [],
      album: track.album || {
        id: track.album?.id || '',
        name: track.album?.name || '',
        images: track.album?.images || []
      }
    };
    
    element.dataset.trackData = JSON.stringify(trackData);

    const checkboxContainer = document.createElement('div');
    checkboxContainer.className = 'track-checkbox-container';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'track-select';
    checkbox.addEventListener('change', (e) => {
      e.stopPropagation();
      if (checkbox.checked) {
        if (!isInLobby(track.id) && !isTrackInAnyTier(track.id)) {
          addToLobbyFromSearch(trackData);
        }
      } else {
        removeFromLobbyById(track.id);
      }
    });
    checkboxContainer.appendChild(checkbox);
    element.appendChild(checkboxContainer);

    const imageContainer = document.createElement('div');
    imageContainer.className = 'track-image-container';
    const img = document.createElement('img');
    img.src = track.album?.images?.[0]?.url || 'https://via.placeholder.com/80';
    img.alt = track.name;
    img.className = 'track-art';
    imageContainer.appendChild(img);
    element.appendChild(imageContainer);

    const infoDiv = document.createElement('div');
    infoDiv.className = 'track-info';
    
    const titleDiv = document.createElement('div');
    titleDiv.className = 'track-title';
    titleDiv.textContent = track.name || 'Unknown Track';
    infoDiv.appendChild(titleDiv);

    const artistDiv = document.createElement('div');
    artistDiv.className = 'track-artist';
    artistDiv.textContent = track.artists?.map(artist => artist.name).join(', ') || 'Unknown Artist';
    infoDiv.appendChild(artistDiv);

    element.appendChild(infoDiv);

    return element;
  }

  function createTrackBaseElement(track, isLobby = false) {
    const div = document.createElement('div');
    div.className = `track ${isLobby ? 'lobby-track' : 'tier-track'}`;
    div.dataset.id = track.id;
    
    const trackData = {
      id: track.id,
      uri: track.uri || `spotify:track:${track.id}`,
      name: track.name || 'Unknown Track',
      artists: track.artists || [],
      album: track.album || {
        id: track.album?.id || '',
        name: track.album?.name || '',
        images: track.album?.images || []
      }
    };
    
    div.dataset.trackData = JSON.stringify(trackData);
    div.draggable = true;

    const imageUrl = track.album?.images?.[0]?.url || 'https://via.placeholder.com/80';
    const artists = track.artists?.map(a => a.name).join(', ') || 'Various Artists';

    div.innerHTML = `
      <div class="track-image-container">
        <img src="${imageUrl}" alt="${track.name}" class="track-art" loading="lazy">
      </div>
      <div class="track-info">
        <div class="track-title">${track.name || 'Unknown Track'}</div>
        ${isLobby ? `<div class="track-artist">${artists}</div>` : ''}
      </div>
      ${isLobby ? `
        <button class="add-tier-btn">
          <i class="fas fa-layer-group"></i> Tier
        </button>
      ` : ''}
    `;
    
    if (isLobby) {
      const addBtn = div.querySelector('.add-tier-btn');
      if (addBtn) {
        addBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          showTierModal(trackData, div);
        });
      }
    }
    return div;
  }

  function createAlbumElement(album) {
    const element = document.createElement('div');
    element.className = 'album';
    element.dataset.id = album.id;
    
    // Safely get album data with fallbacks
    const albumName = album.name || 'Unknown Album';
    const artists = album.artists ? album.artists.map(a => a.name).join(', ') : 'Various Artists';
    const totalTracks = album.total_tracks || 0;
    const imageUrl = album.images?.[0]?.url || 'https://via.placeholder.com/80';
    
    element.innerHTML = `
      <div class="album-image-container">
        <img class="album-art" src="${imageUrl}" alt="${albumName}" />
      </div>
      <div class="album-info">
        <div class="album-title">${albumName}</div>
        <div class="album-artist">${artists} • ${totalTracks} tracks</div>
      </div>
      <button class="add-album">
        <i class="fas fa-plus"></i> Add Album
      </button>
    `;

    const addButton = element.querySelector('.add-album');
    addButton.addEventListener('click', (e) => {
      e.stopPropagation();
      console.log('🎵 Adding album to lobby:', album);
      addAlbumToLobby(album);
    });

    return element;
  }

  function createPlaylistElement(playlist) {
    const element = document.createElement('div');
    element.className = 'playlist';
    element.dataset.id = playlist.id;
    
    const playlistName = playlist.name || 'Unknown Playlist';
    const ownerName = playlist.owner?.display_name || 'Unknown';
    const trackCount = playlist.tracks?.total || 0;
    const imageUrl = playlist.images?.[0]?.url || 'https://via.placeholder.com/80';
    
    element.innerHTML = `
      <div class="playlist-image-container">
        <img class="playlist-art" src="${imageUrl}" alt="${playlistName}" />
      </div>
      <div class="playlist-info">
        <div class="playlist-title">${playlistName}</div>
        <div class="playlist-details">
          <span class="playlist-owner">${ownerName}</span>
          <span class="playlist-tracks">• ${trackCount} tracks</span>
        </div>
      </div>
      <button class="add-playlist">
        <i class="fas fa-plus"></i> Add Playlist
      </button>
    `;

    const addButton = element.querySelector('.add-playlist');
    addButton.addEventListener('click', (e) => {
      e.stopPropagation();
      addPlaylistToLobby(playlist);
    });

    return element;
  }

  // --- Content Handling ---
  async function addAlbumToLobby(album) {
    const albumElement = albumResults.querySelector(`[data-id="${album.id}"]`);
    const addButton = albumElement?.querySelector('.add-album');
    
    try {
      if (addButton) {
        addButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Adding...';
        addButton.disabled = true;
      }

      console.log('📀 Fetching album tracks for:', album.id, album.name);
      const response = await fetch(`/api/album-tracks?album_id=${album.id}`);
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to fetch album tracks: ${response.status} ${errorText}`);
      }

      const tracks = await response.json();
      console.log('🎵 Album tracks received:', tracks);

      if (!tracks || tracks.length === 0) {
        showNotification('No tracks found in this album', true);
        return;
      }

      let addedCount = 0;
      const fragment = document.createDocumentFragment();
      
      tracks.forEach(track => {
        try {
          // Create proper track object with all required fields
          const trackWithContext = {
            id: track.id,
            uri: track.uri || `spotify:track:${track.id}`,
            name: track.name || 'Unknown Track',
            artists: track.artists || [],
            album: {
              id: album.id,
              name: album.name,
              images: album.images || []
            }
          };

          if (!isTrackInAnyTier(trackWithContext.id) && !isInLobby(trackWithContext.id)) {
            const trackEl = createTrackBaseElement(trackWithContext, true);
            trackEl.classList.add('album-track');
            fragment.appendChild(trackEl);
            addedCount++;
          }
        } catch (trackError) {
          console.error('❌ Error processing track:', track, trackError);
        }
      });

      if (addedCount > 0) {
        lobby.appendChild(fragment);
        showNotification(`🎵 Added ${addedCount} tracks from "${album.name}"`);
        
        // Add highlight animation to new tracks
        setTimeout(() => {
          fragment.childNodes.forEach(track => {
            track.classList.add('highlight');
            setTimeout(() => track.classList.remove('highlight'), 2000);
          });
        }, 100);
      } else {
        showNotification('All tracks from this album are already in your tier list or lobby', true);
      }

    } catch (error) {
      console.error('❌ Album add error:', error);
      showNotification(`Failed to add album: ${error.message}`, true);
    } finally {
      if (addButton) {
        addButton.innerHTML = '<i class="fas fa-plus"></i> Add Album';
        addButton.disabled = false;
      }
    }
  }

  async function addPlaylistToLobby(playlist) {
    const playlistElement = playlistResults.querySelector(`[data-id="${playlist.id}"]`);
    const addButton = playlistElement?.querySelector('.add-playlist');
    
    try {
      if (addButton) {
        addButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Adding...';
        addButton.disabled = true;
      }

      console.log('📋 Fetching playlist tracks for:', playlist.id, playlist.name);
      const response = await fetch(`/api/playlists/${playlist.id}/tracks`);
      
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Failed to fetch playlist tracks: ${response.status} ${errorText}`);
      }

      const tracks = await response.json();
      console.log('🎵 Playlist tracks received:', tracks.length);

      if (!tracks || tracks.length === 0) {
        showNotification('No tracks found in this playlist', true);
        return;
      }

      let addedCount = 0;
      const fragment = document.createDocumentFragment();
      
      tracks.forEach(track => {
        if (!isTrackInAnyTier(track.id) && !isInLobby(track.id)) {
          const trackEl = createTrackBaseElement(track, true);
          trackEl.classList.add('playlist-track');
          fragment.appendChild(trackEl);
          addedCount++;
        }
      });

      if (addedCount > 0) {
        lobby.appendChild(fragment);
        showNotification(`Added ${addedCount} tracks from "${playlist.name}"`);
      } else {
        showNotification('All tracks from this playlist are already in your tier list or lobby', true);
      }

    } catch (error) {
      console.error('❌ Playlist add error:', error);
      showNotification(`Failed to add playlist: ${error.message}`, true);
    } finally {
      if (addButton) {
        addButton.innerHTML = '<i class="fas fa-plus"></i> Add Playlist';
        addButton.disabled = false;
      }
    }
  }

  // --- Debug Functions ---
  async function debugSearch() {
    const testQueries = ['thriller', 'abbey road', 'dark side', 'nevermind'];
    
    for (const testQuery of testQueries) {
      console.log(`🔍 Debug search for: "${testQuery}"`);
      
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(testQuery)}&type=album`);
        const data = await response.json();
        console.log(`📊 Debug results for "${testQuery}":`, data);
        
        if (data.albums && data.albums.length > 0) {
          console.log(`✅ Found ${data.albums.length} albums for "${testQuery}"`);
          showNotification(`Debug: Found ${data.albums.length} albums for "${testQuery}"`);
          return; // Stop at first successful search
        } else {
          console.log(`❌ No albums found for "${testQuery}"`);
        }
      } catch (error) {
        console.error(`❌ Debug search error for "${testQuery}":`, error);
      }
      
      // Wait a bit between searches
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    
    showNotification('Debug: No albums found in any test search', true);
  }

  // --- Lobby Management ---
  function addToLobbyFromSearch(track) {
    if (isInLobby(track.id) || isTrackInAnyTier(track.id)) return;
    const lobbyTrack = createTrackBaseElement(track, true);
    lobby.appendChild(lobbyTrack);
  }

  function removeFromLobbyById(trackId) {
    const elem = lobby.querySelector(`[data-id="${trackId}"]`);
    if (elem) elem.remove();
  }

  function isInLobby(trackId) {
    return !!lobby.querySelector(`[data-id="${trackId}"]`);
  }

  function isTrackInAnyTier(trackId) {
    return !!document.querySelector(`.tier-track[data-id="${trackId}"]`);
  }

  function selectAllInLobby() {
    songResults.querySelectorAll('.track').forEach(track => {
      const checkbox = track.querySelector('.track-select');
      if (checkbox && !checkbox.checked) {
        const trackId = track.dataset.id;
        if (!isInLobby(trackId) && !isTrackInAnyTier(trackId)) {
          checkbox.checked = true;
          const trackData = JSON.parse(track.dataset.trackData);
          addToLobbyFromSearch(trackData);
        }
      }
    });
  }

  function clearLobby() {
    lobby.innerHTML = '';
  }

  // --- Tier Management ---
  function showTierModal(track, trackElement) {
    if (isTrackInAnyTier(track.id)) {
      showNotification('This track is already in a tier', true);
      return;
    }
    
    const tierModal = document.getElementById('tier-modal');
    const tierSelect = document.getElementById('tier-select');
    tierSelect.innerHTML = '';
    
    document.querySelectorAll('.tier').forEach(tier => {
      const option = document.createElement('option');
      option.value = tier.dataset.tierName;
      option.textContent = `Tier ${tier.dataset.tierName}`;
      tierSelect.appendChild(option);
    });
    
    tierModal.style.display = 'block';
    
    document.getElementById('modal-confirm').onclick = () => {
      const selectedTier = tierSelect.value;
      const tier = document.querySelector(`.tier[data-tier-name="${selectedTier}"]`);
      if (tier) {
        if (isTrackInAnyTier(track.id)) {
          showNotification('This track is already in a tier', true);
        } else if (trackElement && trackElement.parentElement === lobby) {
          trackElement.remove();
          addTrackToTier(track, tier);
        } else {
          addTrackToTier(track, tier);
        }
      }
      closeModal();
    };
  }

  function addTrackToTier(track, tierElement) {
    if (isTrackInAnyTier(track.id)) {
      showNotification('This track is already in a tier', true);
      return false;
    }
    const tierTrack = createTrackBaseElement(track);
    tierElement.querySelector('.tier-content').appendChild(tierTrack);
    return true;
  }

  // --- Enhanced Tier Creation ---
  function createDefaultTiers() {
    const defaultTiers = [
      { letter: 'S', color: '#ff4d4d' },
      { letter: 'A', color: '#ff9a4d' },
      { letter: 'B', color: '#ffdf4d' },
      { letter: 'C', color: '#4dff6b' },
      { letter: 'D', color: '#4dc3ff' }
    ];

    defaultTiers.forEach(tier => addTier(tier.letter, tier.color));
  }

  function addNewTier() {
    const letter = prompt('Enter tier letter (A-Z):', 'F');
    if (!letter || !/^[A-Za-z]$/.test(letter)) {
      showNotification('Please enter a single letter (A-Z)', true);
      return;
    }

    const color = prompt('Enter color (hex code or name):', '#7fbfff');
    if (!color) {
      showNotification('Please enter a valid color', true);
      return;
    }

    addTier(letter.toUpperCase(), color);
  }

  function addTier(letter, color) {
    const tier = document.createElement('div');
    tier.className = 'tier';
    tier.dataset.tierName = letter;
    tier.dataset.tierColor = color;
    
    tier.innerHTML = `
      <div class="tier-header" style="background: linear-gradient(135deg, ${color}, ${color}dd)">
        <input type="text" class="tier-name-editable" value="${letter}" maxlength="2" data-original-value="${letter}">
        <div class="tier-actions">
          <button class="change-color-btn" title="Change Color">
            <i class="fas fa-palette"></i>
          </button>
          <button class="delete-tier"><i class="fas fa-trash"></i></button>
        </div>
      </div>
      <div class="tier-content">
        <div class="empty-tier">
          <p>Drag tracks here</p>
        </div>
      </div>
    `;
    
    const nameInput = tier.querySelector('.tier-name-editable');
    const deleteBtn = tier.querySelector('.delete-tier');
    const colorBtn = tier.querySelector('.change-color-btn');
    
    // Tier name editing
    nameInput.addEventListener('input', (e) => {
      const newValue = e.target.value.toUpperCase();
      e.target.value = newValue;
      tier.dataset.tierName = newValue;
    });
    
    nameInput.addEventListener('blur', (e) => {
      if (!e.target.value.trim()) {
        e.target.value = e.target.dataset.originalValue;
        tier.dataset.tierName = e.target.dataset.originalValue;
      }
    });
    
    nameInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        e.target.blur();
      }
    });
    
    // Color change functionality
    colorBtn.addEventListener('click', () => {
      changeTierColor(tier);
    });
    
    // Delete tier
    deleteBtn.addEventListener('click', () => {
      if (confirm('Delete this tier and all its tracks?')) {
        tier.remove();
        showNotification('Tier deleted');
      }
    });
    
    tierList.appendChild(tier);
    initializeTierSortable(tier);
    return tier;
  }

  function changeTierColor(tier) {
    const currentColor = tier.dataset.tierColor || '#ff4d4d';
    const newColor = prompt('Enter new color (hex code):', currentColor);
    
    if (newColor && /^#([0-9A-F]{3}){1,2}$/i.test(newColor)) {
      tier.dataset.tierColor = newColor;
      tier.querySelector('.tier-header').style.background = `linear-gradient(135deg, ${newColor}, ${newColor}dd)`;
      showNotification('Tier color updated');
    } else if (newColor) {
      showNotification('Please enter a valid hex color code', true);
    }
  }

  // --- Enhanced Save Modal Functions ---
  function showSaveModal() {
    const modal = document.getElementById('save-modal');
    const playlistOptions = document.getElementById('playlist-options');
    const tiersSaveList = document.getElementById('tiers-save-list');
    
    tiersSaveList.innerHTML = '';

    // Add playlist name input (already in HTML, just show/hide based on selection)
    const playlistNameContainer = document.querySelector('.playlist-name-editable-container');
    
    document.querySelectorAll('input[name="save-type"]').forEach(radio => {
      radio.addEventListener('change', () => {
        const isPlaylist = radio.value === 'playlist';
        playlistOptions.style.display = isPlaylist ? 'block' : 'none';
        if (playlistNameContainer) {
          playlistNameContainer.style.display = isPlaylist ? 'block' : 'none';
        }
      });
    });

    // Create tier save items
    document.querySelectorAll('.tier').forEach(tier => {
      const tierName = tier.dataset.tierName;
      const tierColor = tier.dataset.tierColor || '#ff4d4d';
      const trackCount = tier.querySelectorAll('.tier-track').length;
      
      const tierItem = document.createElement('div');
      tierItem.className = `tier-save-item ${trackCount === 0 ? 'disabled' : ''}`;
      tierItem.dataset.originalName = tierName;
      tierItem.dataset.tierColor = tierColor;

      tierItem.innerHTML = `
        <label class="tier-select">
          <input type="checkbox" ${trackCount === 0 ? 'disabled' : 'checked'}>
          <span class="checkmark"></span>
        </label>
        <div class="tier-color-indicator" style="background: ${tierColor}"></div>
        <input type="text" class="tier-save-name-input" value="${tierName}" 
               maxlength="2" ${trackCount === 0 ? 'disabled' : ''}>
        <div class="tier-info">
          <span class="tier-track-count">${trackCount} tracks</span>
        </div>
      `;

      // Add input event listener for tier name editing
      const nameInput = tierItem.querySelector('.tier-save-name-input');
      if (!tierItem.classList.contains('disabled')) {
        nameInput.addEventListener('input', (e) => {
          const newValue = e.target.value.toUpperCase();
          e.target.value = newValue;
        });
        
        nameInput.addEventListener('keypress', (e) => {
          if (e.key === 'Enter') {
            e.target.blur();
          }
        });
      }

      tiersSaveList.appendChild(tierItem);
    });

    // Select all functionality
    const selectAllCheckbox = document.getElementById('select-all-tiers');
    if (selectAllCheckbox) {
      selectAllCheckbox.checked = true;
      selectAllCheckbox.addEventListener('change', (e) => {
        tiersSaveList.querySelectorAll('input[type="checkbox"]:not(:disabled)').forEach(checkbox => {
          checkbox.checked = e.target.checked;
        });
      });
    }

    modal.style.display = 'block';
    
    // Focus on the base name input if playlist option is selected
    setTimeout(() => {
      const playlistRadio = document.querySelector('input[name="save-type"][value="playlist"]');
      if (playlistRadio && playlistRadio.checked) {
        document.getElementById('playlist-base-name')?.focus();
      }
    }, 300);
  }

  function closeSaveModal() {
    const modal = document.getElementById('save-modal');
    
    // Reset save button
    const saveBtn = document.getElementById('save-confirm');
    saveBtn.disabled = false;
    saveBtn.innerHTML = '<i class="fas fa-save"></i> Save';
    saveBtn.onclick = saveAllTiers;
    
    modal.style.display = 'none';
  }

  // --- Enhanced Save Function ---
  async function saveAllTiers() {
    const saveBtn = document.getElementById('save-confirm');
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
  
    try {
      const saveType = document.querySelector('input[name="save-type"]:checked').value;
      
      if (saveType === 'playlist') {
        const baseNameInput = document.getElementById('playlist-base-name');
        const baseName = baseNameInput ? baseNameInput.value.trim() : 'My Tier List';
        
        if (!baseName) {
          throw new Error('Please enter a playlist base name');
        }

        const selectedTierItems = Array.from(document.querySelectorAll('.tier-save-item'))
          .filter(item => item.querySelector('input[type="checkbox"]').checked);

        if (selectedTierItems.length === 0) {
          throw new Error('Please select at least one tier');
        }

        const results = [];
        let createdCount = 0;
        
        for (const tierItem of selectedTierItems) {
          const originalTierName = tierItem.dataset.originalName;
          const customTierName = tierItem.querySelector('.tier-save-name-input').value.trim().toUpperCase() || originalTierName;
          const playlistName = `${baseName} - Tier ${customTierName}`;
          
          // Update progress
          saveBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Creating ${createdCount + 1}/${selectedTierItems.length}...`;

          const tierElement = document.querySelector(`.tier[data-tier-name="${originalTierName}"]`);
          if (!tierElement) {
            console.warn(`Tier ${originalTierName} not found in DOM`);
            continue;
          }

          const trackElements = Array.from(tierElement.querySelectorAll('.tier-track'));
          const uris = trackElements.map(trackEl => {
            try {
              const trackData = JSON.parse(trackEl.dataset.trackData);
              return trackData.uri;
            } catch (e) {
              console.error('Error parsing track data:', e);
              return null;
            }
          }).filter(uri => uri && uri.startsWith('spotify:track:'));

          if (uris.length === 0) {
            showNotification(`Skipping Tier ${customTierName} - no valid tracks found`, true);
            continue;
          }

          console.log(`Creating playlist for Tier ${customTierName} with ${uris.length} tracks`);

          try {
            const response = await fetch('/api/create-playlist', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: playlistName,
                description: `Tier ${customTierName} from "${baseName}" - Created by Tierlist App`,
                uris: uris,
                public: false
              })
            });

            if (!response.ok) {
              const errorData = await response.json();
              throw new Error(errorData.error || `HTTP ${response.status}`);
            }

            const result = await response.json();
            results.push({
              tier: customTierName,
              success: true,
              playlist: result.playlist,
              tracksAdded: result.tracksAdded,
              playlistUrl: `https://open.spotify.com/playlist/${result.playlist.id}`
            });
            
            createdCount++;
            showNotification(`✅ Created "${playlistName}" with ${result.tracksAdded} tracks`);
            
            // Add delay between requests to avoid rate limiting
            if (selectedTierItems.indexOf(tierItem) < selectedTierItems.length - 1) {
              await new Promise(resolve => setTimeout(resolve, 1500));
            }
            
          } catch (tierError) {
            console.error(`Failed to create playlist for Tier ${customTierName}:`, tierError);
            results.push({
              tier: customTierName,
              success: false,
              error: tierError.message
            });
            showNotification(`❌ Failed to create playlist for Tier ${customTierName}`, true);
          }
        }

        // Show final results
        const successful = results.filter(r => r.success).length;
        const failed = results.filter(r => !r.success).length;
        
        if (successful > 0) {
          showNotification(`🎉 Successfully created ${successful} out of ${selectedTierItems.length} playlists!`);
          
          // Create a summary of created playlists
          let summaryMessage = `Created ${successful} playlists:\n`;
          results.filter(r => r.success).forEach(result => {
            summaryMessage += `• Tier ${result.tier}: ${result.playlist.name}\n`;
          });
          
          console.log('Playlist creation summary:', summaryMessage);
        } else {
          throw new Error('No playlists were created successfully');
        }
        
      } else {
        // Image download
        const baseNameInput = document.getElementById('playlist-base-name');
        const baseName = baseNameInput ? baseNameInput.value.trim() : 'My Tier List';
        await downloadTierListAsImage(baseName);
      }
  
      closeSaveModal();
    } catch (error) {
      console.error('Save error:', error);
      showNotification(`Failed to save: ${error.message}`, true);
    } finally {
      saveBtn.disabled = false;
      saveBtn.innerHTML = '<i class="fas fa-save"></i> Save';
    }
  }

  async function downloadTierListAsImage(name) {
    return new Promise((resolve) => {
      const tempName = document.createElement('div');
      tempName.id = 'tier-list-name';
      tempName.textContent = name;
      tempName.style.padding = '1rem';
      tempName.style.fontSize = '1.5rem';
      tempName.style.fontWeight = 'bold';
      tempName.style.textAlign = 'center';
      tempName.style.color = 'white';
      
      const originalName = document.getElementById('tier-list-name');
      if (originalName) {
        originalName.replaceWith(tempName);
      } else {
        tierList.insertAdjacentElement('afterbegin', tempName);
      }

      html2canvas(tierList, {
        scale: 2,
        backgroundColor: '#000000',
        logging: false,
        useCORS: true
      }).then(canvas => {
        const link = document.createElement('a');
        link.download = `${name.replace(/[^a-z0-9]/gi, '_')}_${Date.now()}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        
        if (originalName) {
          tempName.replaceWith(originalName);
        } else {
          tempName.remove();
        }
        
        resolve();
      }).catch(error => {
        console.error('Image generation failed:', error);
        showNotification('Failed to generate image', true);
        resolve();
      });
    });
  }

  // --- Utility Functions ---
  function showNotification(message, isError = false) {
    const notification = document.createElement('div');
    notification.className = `notification ${isError ? 'error' : ''}`;
    notification.textContent = message;
    document.body.appendChild(notification);
    setTimeout(() => {
      notification.classList.add('show');
      setTimeout(() => {
        notification.classList.remove('show');
        setTimeout(() => notification.remove(), 300);
      }, 3000);
    }, 10);
  }

  function closeModal() {
    document.getElementById('tier-modal').style.display = 'none';
  }

  function debounce(func, wait) {
    let timeout;
    return function (...args) {
      clearTimeout(timeout);
      timeout = setTimeout(() => func.apply(this, args), wait);
    };
  }

  // --- Drag and Drop Initialization ---
  function initializeDragAndDrop() {
    new Sortable(songResults, {
      group: {
        name: 'shared',
        pull: 'clone',
        put: false
      },
      sort: false,
      animation: 150,
      ghostClass: 'sortable-ghost'
    });
    
    new Sortable(lobby, {
      group: {
        name: 'shared',
        pull: true,
        put: true
      },
      sort: true,
      animation: 200,
      ghostClass: 'sortable-ghost'
    });
    
    document.querySelectorAll('.tier').forEach(tier => {
      initializeTierSortable(tier);
    });
  }

  function initializeTierSortable(tier) {
    new Sortable(tier.querySelector('.tier-content'), {
      group: {
        name: 'shared',
        put: function (to, from, dragEl) {
          return !document.querySelector(`.tier-track[data-id="${dragEl.dataset.id}"]`);
        }
      },
      animation: 200,
      ghostClass: 'sortable-ghost',
      onAdd: (evt) => {
        evt.item.classList.remove('search-result-track', 'album-track', 'lobby-track', 'playlist-track');
        evt.item.classList.add('tier-track');
        const trackId = evt.item.dataset.id;
        const tierContent = evt.to;
        
        tierContent.querySelectorAll(`.tier-track[data-id="${trackId}"]`).forEach(el => {
          if (el !== evt.item) el.remove();
        });
        
        if (evt.from === lobby) {
          const original = lobby.querySelector(`[data-id="${trackId}"]`);
          if (original) original.remove();
        }
      }
    });
  }
});