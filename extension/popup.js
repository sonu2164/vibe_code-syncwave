document.addEventListener('DOMContentLoaded', () => {
    const roomInput = document.getElementById('room-code');
    const status = document.getElementById('status');
    const connectBtn = document.getElementById('connect-btn');
    const disconnectBtn = document.getElementById('disconnect-btn');

    chrome.storage.local.get('phonespeaker_room', (data) => {
        if (data.phonespeaker_room) {
            roomInput.value = data.phonespeaker_room;
            showStatus(`Room saved: ${data.phonespeaker_room}`, true);
        } else {
            showStatus('Enter a room code and click Connect', false);
        }
    });

    roomInput.addEventListener('input', () => {
        roomInput.value = roomInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    });

    const connectRoom = () => {
        const roomCode = roomInput.value.trim().toUpperCase();
        if (roomCode.length !== 4) {
            showStatus('Enter a 4-character room code', false);
            return;
        }

        chrome.storage.local.set({ phonespeaker_room: roomCode }, () => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                const tab = tabs && tabs[0];
                if (tab && tab.id && tab.url && tab.url.includes('youtube.com')) {
                    chrome.tabs.sendMessage(tab.id, { type: 'PHONESPEAKER_SET_ROOM', roomId: roomCode }, () => {
                        if (chrome.runtime.lastError) {
                            console.warn('No YouTube content script receiver yet:', chrome.runtime.lastError.message);
                        }
                    });
                }
            });
            showStatus(`Connected to room: ${roomCode}`, true);
            if (connectBtn) connectBtn.textContent = 'Connected';
        });
    };

    const disconnectRoom = () => {
        chrome.storage.local.remove('phonespeaker_room', () => {
            chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                const tab = tabs && tabs[0];
                if (tab && tab.id && tab.url && tab.url.includes('youtube.com')) {
                    chrome.tabs.sendMessage(tab.id, { type: 'PHONESPEAKER_CLEAR_ROOM' }, () => {
                        if (chrome.runtime.lastError) {
                            console.warn('No YouTube content script receiver yet:', chrome.runtime.lastError.message);
                        }
                    });
                }
            });
            roomInput.value = '';
            showStatus('Disconnected', false);
            if (connectBtn) connectBtn.textContent = 'Connect to Room';
        });
    };

    if (connectBtn) connectBtn.addEventListener('click', connectRoom);
    if (disconnectBtn) disconnectBtn.addEventListener('click', disconnectRoom);

    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.phonespeaker_room) {
            const room = changes.phonespeaker_room.newValue;
            if (room) {
                roomInput.value = room;
                showStatus(`Room saved: ${room}`, true);
                if (connectBtn) connectBtn.textContent = 'Connected';
            } else {
                showStatus('Disconnected', false);
                if (connectBtn) connectBtn.textContent = 'Connect to Room';
            }
        }
    });

    function showStatus(msg, isActive) {
        status.textContent = msg;
        status.classList.toggle('active', !!isActive);
    }
});
