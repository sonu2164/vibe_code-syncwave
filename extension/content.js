// PhoneSpeaker YouTube Extension - Content Script
// Runs in the YouTube tab context and manages audio state/commands

const POLL_INTERVAL = 1000; // Poll every 1 second
const SERVER_URL = 'http://localhost:3000'; // Adjust if server on different host
let currentRoomId = null;
let pollIntervalId = null;
let commandCheckIntervalId = null;

// Initialize: Get room ID from storage and start polling
chrome.storage.local.get('phonespeaker_room', (data) => {
    if (data.phonespeaker_room) {
        currentRoomId = data.phonespeaker_room;
        startPolling();
    }
});

// Listen for room ID changes from popup
chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.phonespeaker_room) {
        currentRoomId = changes.phonespeaker_room.newValue;
        if (currentRoomId) {
            if (pollIntervalId) clearInterval(pollIntervalId);
            startPolling();
        } else {
            stopPolling();
        }
    }
});

chrome.runtime.onMessage.addListener((message) => {
    if (!message || typeof message !== 'object') return;

    if (message.type === 'PHONESPEAKER_SET_ROOM' && message.roomId) {
        currentRoomId = message.roomId;
        startPolling();
    }

    if (message.type === 'PHONESPEAKER_CLEAR_ROOM') {
        currentRoomId = null;
        stopPolling();
    }
});

function startPolling() {
    if (!currentRoomId) return;
    if (pollIntervalId) clearInterval(pollIntervalId);

    // Poll YouTube state and send to server
    pollIntervalId = setInterval(() => {
        const state = getYouTubeState();
        if (state) {
            fetch(`${SERVER_URL}/youtube-state`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    roomId: currentRoomId,
                    ...state
                })
            }).catch(err => console.log('Could not reach PhoneSpeaker server:', err.message));
        }
    }, POLL_INTERVAL);

    // Check for commands from server
    if (commandCheckIntervalId) clearInterval(commandCheckIntervalId);
    commandCheckIntervalId = setInterval(() => {
        if (!currentRoomId) return;
        fetch(`${SERVER_URL}/youtube-command/${currentRoomId}`)
            .then(r => r.json())
            .then(cmd => {
                if (cmd && cmd.action) {
                    executeCommand(cmd.action, cmd.args);
                }
            })
            .catch(err => console.log('Command check error:', err.message));
    }, POLL_INTERVAL);

    // Send an immediate state update instead of waiting a second
    const immediateState = getYouTubeState();
    if (immediateState) {
        fetch(`${SERVER_URL}/youtube-state`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                roomId: currentRoomId,
                ...immediateState
            })
        }).catch(err => console.log('Could not reach PhoneSpeaker server:', err.message));
    }
}

function stopPolling() {
    if (pollIntervalId) {
        clearInterval(pollIntervalId);
        pollIntervalId = null;
    }
    if (commandCheckIntervalId) {
        clearInterval(commandCheckIntervalId);
        commandCheckIntervalId = null;
    }
}

function getYouTubeState() {
    try {
        const video = document.querySelector('video');
        if (!video) return null;

        // Parse title: YouTube format is "Video Title - YouTube"
        let title = document.title;
        if (title.includes(' - YouTube')) {
            title = title.replace(' - YouTube', '').trim();
        }

        // Extract video ID from URL
        const url = window.location.href;
        const videoIdMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\n?#]+)/);
        const videoId = videoIdMatch ? videoIdMatch[1] : null;

        const channel =
            document.querySelector('ytd-channel-name a')?.textContent?.trim() ||
            document.querySelector('#owner #channel-name a')?.textContent?.trim() ||
            document.querySelector('#owner ytd-channel-name a')?.textContent?.trim() ||
            'YouTube';

        return {
            title,
            url,
            channel,
            videoId,
            currentTime: video.currentTime,
            duration: video.duration,
            paused: video.paused
        };
    } catch (e) {
        console.error('Error getting YouTube state:', e);
        return null;
    }
}

function executeCommand(action, args = {}) {
    try {
        const video = document.querySelector('video');
        if (!video) return;

        switch (action) {
            case 'play':
                video.play().catch(e => console.error('Play error:', e));
                break;

            case 'pause':
                video.pause();
                break;

            case 'seek':
                if (typeof args.time === 'number') {
                    video.currentTime = args.time;
                }
                break;

            case 'next':
                // Try to find and click the next button
                const nextBtn = document.querySelector('[aria-label="Next"] button') ||
                    document.querySelector('[aria-label*="Next"] button') ||
                    document.querySelector('.ytp-next-button');
                if (nextBtn) nextBtn.click();
                break;

            case 'prev':
                // Seek to 0 (restart video) or click playlist prev button
                if (video.currentTime > 3) {
                    video.currentTime = 0;
                } else {
                    const prevBtn = document.querySelector('[aria-label="Previous"] button') ||
                        document.querySelector('[aria-label*="Previous"] button');
                    if (prevBtn) prevBtn.click();
                }
                break;

            default:
                console.warn('Unknown command:', action);
        }
    } catch (e) {
        console.error('Error executing command:', action, e);
    }
}
