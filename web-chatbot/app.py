import os
from dotenv import load_dotenv
from flask import Flask, render_template, request, jsonify, Response, stream_with_context
import requests
import json

# --- 1. Configuration and Initialization ---

app = Flask(__name__)
load_dotenv()

OLLAMA_BASE_URL = os.getenv('OLLAMA_BASE_URL', 'http://localhost:11434')
MODEL_NAME = os.getenv('MODEL_NAME', 'gemma:2b')
print(f"Using model: {MODEL_NAME}")

system_instructions = """
You are "WebDevBot", an expert web developer chatbot.
Your personality is friendly, helpful, concise, and highly technical.
Your specialties are HTML, CSS, JavaScript, React, Node.js, and Python.
When a user asks a question, provide a clear, step-by-step answer
and include code examples in Markdown format.
"""

# --- 2. Define the App Routes (Web Pages) ---

@app.route("/")
def home():
    """Serves the main HTML page."""
    # This file (index.html) must contain the JavaScript
    # to manage the chat history, as explained in the next step.
    return render_template('index.html')

# --- 3. Define the API Endpoint ---

# CHANGED: This function now accepts a list of messages
def stream_model_response(user_messages: list):
    """A generator function that streams the model's response."""
    
    # Prepend the system instructions to the conversation
    messages_with_system = [
        {"role": "system", "content": system_instructions},
        *user_messages  # Unpack the list of user/assistant messages
    ]
    
    try:
        print(f"Calling Ollama chat stream for model {MODEL_NAME}")
        response = requests.post(
            f"{OLLAMA_BASE_URL}/api/chat",  # <-- CHANGED: Use the /api/chat endpoint
            json={
                "model": MODEL_NAME,
                "messages": messages_with_system,  # <-- CHANGED: Pass the full message history
                "stream": True
            },
            stream=True
        )

        if response.status_code != 200:
            error_text = response.text
            print(f"Ollama stream error: {error_text}")
            yield f"data: {json.dumps({'error': 'Ollama error: ' + error_text})}\n\n"
            return

        for line in response.iter_lines():
            if line:
                try:
                    data = json.loads(line.decode('utf-8'))
                    
                    # CHANGED: The chat endpoint streams 'message' objects
                    if 'message' in data and 'content' in data['message']:
                        chunk = data['message']['content'] # <-- Get content from message object
                        yield f"data: {json.dumps({'token': chunk})}\n\n"
                    
                    if data.get('done', False):
                        break
                except json.JSONDecodeError as e:
                    print(f"Error decoding JSON line: {e} - Line: '{line}'")
        
        yield f"data: {json.dumps({'done': True})}\n\n"

    except requests.exceptions.ConnectionError as e:
        print(f"Connection error: {e}")
        yield f"data: {json.dumps({'error': f'ERROR: Cannot connect to Ollama at {OLLAMA_BASE_URL}. Make sure Ollama is running.'})}\n\n"
    except Exception as e:
        print(f"Unexpected stream error: {e}")
        yield f"data: {json.dumps({'error': 'An unexpected error occurred during streaming.'})}\n\n"


@app.route("/chat", methods=['POST'])
def handle_chat():
    """Handles messages sent from the frontend."""
    try:
        # CHANGED: Expect a 'messages' array from the frontend
        user_messages = request.json['messages']
        
        if not isinstance(user_messages, list):
             return jsonify({'error': 'Invalid payload: "messages" must be a list.'}), 400
            
        return Response(
            # CHANGED: Pass the whole list to the stream function
            stream_with_context(stream_model_response(user_messages)),
            content_type='text/event-stream'
        )
    except Exception as e:
        print(f"Error handling chat: {e}")
        return jsonify({'error': str(e)}), 500

# --- 4. Run the App ---
if __name__ == "__main__":
    app.run(debug=True)