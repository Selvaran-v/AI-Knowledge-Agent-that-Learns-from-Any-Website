const API_BASE = 'http://localhost:8000';
let kbId = localStorage.getItem('current_kb_id');
let sessionId = 'session_' + Math.random().toString(36).substr(2, 9);
let pollingInterval;

// -- Index.html Functions --

async function startCrawling() {
    const urlInput = document.getElementById('websiteUrl').value;
    if (!urlInput) return alert("Please enter a valid URL");

    try {
        const urlObj = new URL(urlInput);
    } catch {
        return alert("Invalid URL format. Include http:// or https://");
    }

    const btn = document.getElementById('crawlBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Starting...';

    document.getElementById('progressSection').style.display = 'block';
    
    try {
        const response = await fetch(`${API_BASE}/crawl`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({url: urlInput})
        });
        
        if (!response.ok) throw new Error("Crawl request failed");
        
        const data = await response.json();
        kbId = data.kb_id;
        localStorage.setItem('current_kb_id', kbId);
        
        pollStatus();
    } catch (e) {
        alert("Error connecting to server. Is the backend running?");
        btn.disabled = false;
        btn.innerText = 'Start Crawling';
    }
}

async function pollStatus() {
    pollingInterval = setInterval(async () => {
        try {
            const res = await fetch(`${API_BASE}/status?kb_id=${kbId}`);
            if (!res.ok) return;
            
            const data = await res.json();
            
            document.getElementById('pagesCrawled').innerText = data.pages_crawled;
            document.getElementById('chunksCreated').innerText = data.chunks_created;
            
            // Artificial progress calculation based on pages
            let progress = Math.min(Math.round((data.pages_crawled / 50) * 100), 95);
            if (data.status === 'completed') progress = 100;
            
            const bar = document.getElementById('crawlProgressBar');
            bar.style.width = `${progress}%`;
            bar.innerText = `${progress}%`;
            
            document.getElementById('statusText').innerText = `Status: ${data.status.toUpperCase()}`;
            
            if (data.status === 'completed') {
                clearInterval(pollingInterval);
                document.getElementById('crawlBtn').innerText = 'Completed!';
                setTimeout(() => {
                    window.location.href = `chat.html?kb_id=${kbId}`;
                }, 1500);
            } else if (data.status === 'error') {
                clearInterval(pollingInterval);
                document.getElementById('statusText').innerText = `Error: ${data.error}`;
                document.getElementById('crawlBtn').disabled = false;
                document.getElementById('crawlBtn').innerText = 'Try Again';
            }
            
        } catch (e) {
            console.error("Polling error", e);
        }
    }, 2000);
}

// -- Chat.html Functions --

async function initChat() {
    const urlParams = new URLSearchParams(window.location.search);
    kbId = urlParams.get('kb_id') || localStorage.getItem('current_kb_id');
    
    if (!kbId) {
        window.location.href = 'index.html';
        return;
    }
    
    // Load history
    try {
        const res = await fetch(`${API_BASE}/history?session_id=${sessionId}`);
        if (res.ok) {
            const data = await res.json();
            data.history.forEach(msg => appendMessage(msg.role, msg.content, false));
        }
    } catch (e) {
        console.error("Could not load history");
    }
    
    // Setup Markdown
    marked.setOptions({
        highlight: function(code, lang) {
            const language = hljs.getLanguage(lang) ? lang : 'plaintext';
            return hljs.highlight(code, { language }).value;
        }
    });
}

function appendMessage(role, content, animate = true) {
    const container = document.getElementById('chatHistory');
    const msgDiv = document.createElement('div');
    msgDiv.className = `chat-message ${role}`;
    
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    
    if (role === 'assistant') {
        contentDiv.innerHTML = marked.parse(content);
        addCopyButtons(contentDiv);
    } else {
        contentDiv.innerText = content;
    }
    
    msgDiv.appendChild(contentDiv);
    container.appendChild(msgDiv);
    container.scrollTop = container.scrollHeight;
    return contentDiv;
}

function showTyping() {
    const container = document.getElementById('chatHistory');
    const msgDiv = document.createElement('div');
    msgDiv.id = 'typingIndicator';
    msgDiv.className = 'chat-message assistant';
    msgDiv.innerHTML = `
        <div class="typing-indicator">
            <span></span><span></span><span></span>
        </div>
    `;
    container.appendChild(msgDiv);
    container.scrollTop = container.scrollHeight;
}

function removeTyping() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) indicator.remove();
}

function updateSources(sources) {
    const container = document.getElementById('sourcesList');
    container.innerHTML = '';
    
    if (!sources || sources.length === 0) {
        container.innerHTML = '<p class="text-muted">No sources used.</p>';
        return;
    }
    
    sources.forEach(src => {
        const card = document.createElement('div');
        card.className = 'source-card';
        card.innerHTML = `
            <a href="${src.url}" target="_blank">${src.title || 'Source Page'}</a>
            <div class="d-flex justify-content-between align-items-center mt-2">
                <small class="text-muted text-truncate" style="max-width: 70%;" title="${src.url}">${src.url}</small>
                <span class="score-badge">Match: ${(1 / (1 + src.similarity_score)).toFixed(2)}</span>
            </div>
        `;
        container.appendChild(card);
    });
}

async function sendMessage() {
    const input = document.getElementById('chatInput');
    const message = input.value.trim();
    if (!message) return;
    
    input.value = '';
    appendMessage('user', message);
    showTyping();
    document.getElementById('sendBtn').disabled = true;
    
    try {
        const response = await fetch(`${API_BASE}/chat`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({message: message, kb_id: kbId, session_id: sessionId})
        });
        
        removeTyping();
        
        if (!response.ok) {
            appendMessage('assistant', 'Sorry, an error occurred.');
            return;
        }
        
        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        
        let assistantContent = '';
        let contentDiv = appendMessage('assistant', '');
        
        while (true) {
            const {done, value} = await reader.read();
            if (done) break;
            
            const chunk = decoder.decode(value, {stream: true});
            const lines = chunk.split('\n').filter(line => line.trim() !== '');
            
            for (let line of lines) {
                try {
                    const data = JSON.parse(line);
                    if (data.type === 'sources') {
                        updateSources(data.data);
                    } else if (data.type === 'chunk') {
                        assistantContent += data.data;
                        contentDiv.innerHTML = marked.parse(assistantContent);
                        document.getElementById('chatHistory').scrollTop = document.getElementById('chatHistory').scrollHeight;
                    }
                } catch (e) {
                    console.error("JSON parse error on stream", e);
                }
            }
        }
        addCopyButtons(contentDiv);
        
    } catch (e) {
        removeTyping();
        appendMessage('assistant', 'Connection error.');
    } finally {
        document.getElementById('sendBtn').disabled = false;
        input.focus();
    }
}

function addCopyButtons(container) {
    const blocks = container.querySelectorAll('pre');
    blocks.forEach(block => {
        if (block.querySelector('.copy-btn')) return; // Already has button
        
        const btn = document.createElement('button');
        btn.className = 'copy-btn';
        btn.innerHTML = '<i class="bi bi-clipboard"></i> Copy';
        
        btn.onclick = () => {
            const code = block.querySelector('code');
            const text = code ? code.innerText : block.innerText;
            navigator.clipboard.writeText(text);
            btn.innerHTML = '<i class="bi bi-check2"></i> Copied!';
            setTimeout(() => {
                btn.innerHTML = '<i class="bi bi-clipboard"></i> Copy';
            }, 2000);
        };
        
        block.appendChild(btn);
    });
}

function handleKeyPress(event) {
    if (event.key === 'Enter') {
        sendMessage();
    }
}
