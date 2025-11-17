document.addEventListener('DOMContentLoaded', () => {
    
    // --- 1. STATE MANAGEMENT ---
    const HISTORY_STORAGE_KEY = 'ollamaChatHistory';
    let allChats = [];
    let currentChatId = null;
    let conversationHistory = [];

    // --- 2. ELEMENT SELECTORS ---
    const appContainer = document.getElementById('app-container'); // NEW
    const historyToggleBtn = document.getElementById('historyToggleBtn'); // NEW
    const chatMessages = document.getElementById('chatMessages');
    const userInput = document.getElementById('userInput');
    const sendBtn = document.getElementById('sendBtn');
    const newChatBtn = document.getElementById('newChatBtn');
    const historyList = document.getElementById('history-list');

    // --- 3. EVENT LISTENERS ---
    sendBtn.addEventListener('click', sendMessage);
    userInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            sendMessage();
        }
    });

    // --- NEW: Sidebar Toggle Logic ---
    historyToggleBtn.addEventListener('click', toggleSidebar);
    newChatBtn.addEventListener('click', () => {
        startNewChat();
        toggleSidebar(false); // Force close sidebar
    });

    function toggleSidebar(forceState) {
        if (typeof forceState === 'boolean') {
            appContainer.classList.toggle('sidebar-open', forceState);
        } else {
            appContainer.classList.toggle('sidebar-open');
        }
    }
    
    // --- 4. INITIALIZATION ---
    function initializeApp() {
        loadAllChatsFromStorage();
        renderHistorySidebar();
        startNewChat(); 
    }

    // --- 5. CORE CHAT FUNCTIONS ---

    function startNewChat() {
        currentChatId = null;
        conversationHistory = [];
        chatMessages.innerHTML = '';
        addMessageToUI("bot", "👋 Hi! I'm WebDevBot. Ask me anything about web development!");
        renderHistorySidebar(); // De-select any active chat
        setLoading(false);
        userInput.focus();
    }

    function loadChat(chatId) {
        const chat = allChats.find(c => c.id === chatId);
        if (!chat) return;
        
        currentChatId = chat.id;
        conversationHistory = JSON.parse(JSON.stringify(chat.messages));
        
        renderChatWindow();
        renderHistorySidebar(); // Highlight active chat
        setLoading(false);
    }

    async function sendMessage() {
        const messageText = userInput.value.trim();
        if (messageText === '') return;

        setLoading(true);
        const userMessage = { role: "user", content: messageText };

        if (currentChatId === null) {
            currentChatId = 'chat-' + Date.now();
            const title = messageText.length > 30 ? messageText.substring(0, 30) + '...' : messageText;
            
            conversationHistory.push(userMessage);
            
            allChats.push({
                id: currentChatId,
                title: title,
                messages: conversationHistory 
            });
            
            renderHistorySidebar(); // New chat appears
        
        } else {
            conversationHistory.push(userMessage);
        }

        addMessageToUI(userMessage.role, userMessage.content);
        userInput.value = '';

        let assistantResponse = '';
        const assistantMessageElement = addMessageToUI("bot", "");

        try {
            const response = await fetch('/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: conversationHistory })
            });

            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                const sseLines = decoder.decode(value, {stream: true}).split('\n\n');
                for (const line of sseLines) {
                    if (line.startsWith('data:')) {
                        const dataChunk = line.substring(5).trim();
                        try {
                            const parsedData = JSON.parse(dataChunk);
                            if (parsedData.token) {
                                assistantResponse += parsedData.token;
                                assistantMessageElement.textContent = assistantResponse;
                            } else if (parsedData.error) {
                                assistantMessageElement.textContent = parsedData.error;
                                assistantMessageElement.classList.add('error');
                            }
                        } catch (e) { /* Ignore */ }
                    }
                }
                chatMessages.scrollTop = chatMessages.scrollHeight;
            }

        } catch (error) {
            console.error('Fetch error:', error);
            assistantMessageElement.textContent = 'Error connecting to the server.';
            assistantMessageElement.classList.add('error');
        } finally {
            const assistantMessage = { role: "assistant", content: assistantResponse };
            conversationHistory.push(assistantMessage);
            
            saveChatToStorage();
            formatCodeInElement(assistantMessageElement);
            setLoading(false);
        }
    }

    // --- 6. LOCALSTORAGE & RENDER FUNCTIONS ---

    function saveChatToStorage() {
        const chat = allChats.find(c => c.id === currentChatId);
        if (chat) {
            chat.messages = JSON.parse(JSON.stringify(conversationHistory));
            saveAllChatsToStorage();
        }
    }

    function loadAllChatsFromStorage() {
        const storedChats = localStorage.getItem(HISTORY_STORAGE_KEY);
        allChats = storedChats ? JSON.parse(storedChats) : [];
    }

    function saveAllChatsToStorage() {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(allChats));
    }

    function renderHistorySidebar() {
        historyList.innerHTML = '';
        
        if (allChats.length === 0) {
            historyList.innerHTML = '<li class="no-history">No history yet.</li>';
            return;
        }

        allChats.slice().reverse().forEach(chat => {
            const li = document.createElement('li');
            li.textContent = chat.title;
            li.dataset.chatId = chat.id;
            
            if (chat.id === currentChatId) {
                li.classList.add('active');
            }
            
            // --- MODIFIED: Close sidebar on chat selection ---
            li.addEventListener('click', () => {
                if (currentChatId !== chat.id) {
                    loadChat(chat.id);
                }
                toggleSidebar(false); // Force close sidebar
            });
            historyList.appendChild(li);
        });
    }

    function renderChatWindow() {
        chatMessages.innerHTML = '';
        conversationHistory.forEach(message => {
            const p = addMessageToUI(message.role, message.content);
            if (message.role === 'bot') {
                formatCodeInElement(p);
            }
        });
        chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    // --- 7. HELPER FUNCTIONS (Unchanged) ---

    function addMessageToUI(role, content) {
        const messageDiv = document.createElement('div');
        const roleClass = (role === 'user')? 'user-message' : 'bot-message';
        messageDiv.classList.add('message', roleClass);
        const p = document.createElement('p');
        p.textContent = content;
        messageDiv.appendChild(p);
        chatMessages.appendChild(messageDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
        return p;
    }

    function setLoading(isLoading) {
        sendBtn.disabled = isLoading;
        userInput.disabled = isLoading;
        if (!isLoading) userInput.focus();
    }

    function formatCodeInElement(element) {
        let content = element.textContent;
        const codeBlockRegex = /```([\w+]*)\n([\s\S]*?)```/g;
        if (!content.includes('```')) return;
        content = content.replace(codeBlockRegex, (match, lang, code) => {
            const escapedCode = code.replace(/</g, '&lt;').replace(/>/g, '&gt;');
            return `<pre><code>${escapedCode}</code></pre>`;
        });
        element.innerHTML = content;
    }

    // --- START THE APP ---
    initializeApp();
});