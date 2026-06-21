// DOM Elements
const chatForm = document.getElementById('chat-form');
const userInput = document.getElementById('user-input');
const chatBox = document.getElementById('chat-box');

// Store conversation history
let conversationHistory = [];

/**
 * Format AI response text with proper line breaks and markdown parsing
 * @param {string} text - The raw text from AI
 * @param {string} role - The message role (user or model)
 * @returns {string} - Formatted HTML string
 */
function formatMessage(text, role) {
  if (role === 'user') {
    // User messages: just escape HTML and convert newlines to <br>
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\n/g, '<br>');
  }
  
  // AI messages: parse markdown and format
  // First, protect <b> tags from being escaped
  const boldPlaceholder = '___BOLD_START___';
  const boldEndPlaceholder = '___BOLD_END___';
  
  let formatted = text
    .replace(/<b>/g, boldPlaceholder)
    .replace(/<\/b>/g, boldEndPlaceholder)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '___NEWLINE___')
    .replace(new RegExp(boldPlaceholder, 'g'), '<b>')
    .replace(new RegExp(boldEndPlaceholder, 'g'), '</b>');

  // Split into lines for processing
  const lines = formatted.split('___NEWLINE___');
  const result = [];
  let inCodeBlock = false;
  let codeBlockContent = '';

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // Handle code blocks (```)
    if (line.includes('```')) {
      if (inCodeBlock) {
        // End code block
        result.push(`<pre><code>${codeBlockContent}</code></pre>`);
        codeBlockContent = '';
        inCodeBlock = false;
      } else {
        // Start code block
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBlockContent += line + '\n';
      continue;
    }

    // Headers (# ## ###)
    if (line.match(/^#{1,3}\s/)) {
      const level = line.match(/^#+/)[0].length;
      const headerText = line.replace(/^#+\s/, '');
      result.push(`<h${level} class="ai-header">${headerText}</h${level}>`);
      continue;
    }

    // Ordered lists (1. 2. 3. etc)
    if (line.match(/^\d+\.\s/)) {
      const listItem = line.replace(/^\d+\.\s/, '');
      result.push(`<li class="ordered">${formatInline(listItem)}</li>`);
      continue;
    }

    // Unordered lists (- or *)
    if (line.match(/^[\-\*]\s/)) {
      const listItem = line.replace(/^[\-\*]\s/, '');
      result.push(`<li>${formatInline(listItem)}</li>`);
      continue;
    }

    // Regular paragraph
    if (line.trim()) {
      result.push(`<p>${formatInline(line)}</p>`);
    } else if (result.length > 0 && !result[result.length - 1].includes('<li>')) {
      // Add spacing between paragraphs
      result.push('<br>');
    }
  }

  return result.join('');
}

/**
 * Format inline elements (bold, italic, code)
 * @param {string} text - Text to format
 * @returns {string} - Formatted text
 */
function formatInline(text) {
  // Convert **text** to bold
  text = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  
  // Convert __text__ to bold
  text = text.replace(/__(.*?)__/g, '<strong>$1</strong>');
  
  // Convert *text* to italic (but not **)
  text = text.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  
  // Convert _text_ to italic
  text = text.replace(/_([^_]+)_/g, '<em>$1</em>');
  
  // Convert `code` to inline code
  text = text.replace(/`([^`]+)`/g, '<code>$1</code>');

  return text;
}

/**
 * Creates and appends a message to the chat box
 * @param {string} role - 'user' or 'model'
 * @param {string} text - The message text
 * @param {string} id - Optional unique ID for the message (used for "Thinking..." replacement)
 */
function addMessageToChat(role, text, id = null) {
  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${role}-message`;
  messageDiv.innerHTML = formatMessage(text, role);
  if (id) messageDiv.id = id;
  chatBox.appendChild(messageDiv);
  // Auto-scroll to bottom
  chatBox.scrollTop = chatBox.scrollHeight;
}

/**
 * Sends the user's message to the backend and handles the response
 * @param {string} userMessage - The user's input text
 */
async function sendMessage(userMessage) {
  // Add user message to chat history and display
  conversationHistory.push({
    role: 'user',
    text: userMessage
  });
  addMessageToChat('user', userMessage);

  // Create a unique ID for the temporary "Thinking..." message
  const thinkingId = `thinking-${Date.now()}`;
  addMessageToChat('model', 'Thinking...', thinkingId);

  try {
    // Prepare the request payload
    const payload = {
      conversation: conversationHistory
    };

    // Send POST request to backend
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    // Check if response is OK
    if (!response.ok) {
      throw new Error(`Server error: ${response.status} ${response.statusText}`);
    }

    // Parse the JSON response
    const data = await response.json();

    // Validate that result exists in the response
    if (!data.result) {
      throw new Error('No result received from server');
    }

    const aiResponse = data.result;

    // Add AI response to conversation history
    conversationHistory.push({
      role: 'model',
      text: aiResponse
    });

    // Replace "Thinking..." message with actual response
    const thinkingMessage = document.getElementById(thinkingId);
    if (thinkingMessage) {
      thinkingMessage.textContent = aiResponse;
    }

  } catch (error) {
    // Log error for debugging
    console.error('Error sending message:', error);

    // Determine error message based on error type
    let errorMessage = 'Failed to get response from server.';
    if (error instanceof TypeError) {
      // Network error or CORS issue
      errorMessage = 'Failed to connect to server. Please check your connection.';
    } else if (error.message === 'No result received from server') {
      errorMessage = 'Sorry, no response received.';
    }

    // Replace "Thinking..." message with error message
    const thinkingMessage = document.getElementById(thinkingId);
    if (thinkingMessage) {
      thinkingMessage.textContent = errorMessage;
      thinkingMessage.classList.add('error-message');
    }

    // Remove the user message from history since the request failed
    conversationHistory.pop();
  }
}

/**
 * Handle form submission
 */
chatForm.addEventListener('submit', (event) => {
  event.preventDefault();

  // Get user input and trim whitespace
  const userMessage = userInput.value.trim();

  // Validate input is not empty
  if (!userMessage) return;

  // Clear input field
  userInput.value = '';
  userInput.focus();

  // Send message to backend
  sendMessage(userMessage);
});

// Optional: Focus on input field when page loads
userInput.focus();
