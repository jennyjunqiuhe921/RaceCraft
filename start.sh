#!/bin/bash
# SmartFair AI - Startup Script
# This script helps you start both backend and frontend services

echo "🚀 SmartFair AI - Startup Script"
echo "================================="

# Check if we're in the project directory
if [ ! -f "README.md" ]; then
    echo "❌ Error: Please run this script from ~/Projects/SmartFair-AI"
    exit 1
fi

# Function to start backend
start_backend() {
    echo ""
    echo "📦 Starting Backend (FastAPI)..."
    echo "================================="

    cd backend

    # Check if venv exists
    if [ ! -d "venv" ]; then
        echo "📝 Creating virtual environment..."
        python3 -m venv venv
    fi

    # Activate venv
    source venv/bin/activate

    # Install dependencies
    echo "📥 Installing dependencies..."
    pip install -r requirements.txt

    # Check .env file
    if [ ! -f ".env" ]; then
        echo "⚠️  Creating .env from .env.example..."
        cp .env.example .env
        echo "📝 Please edit backend/.env and add your API keys"
    fi

    # Start backend
    echo "✅ Starting FastAPI server on http://localhost:8000"
    echo "📚 API docs will be at http://localhost:8000/docs"
    echo ""
    python main.py
}

# Function to start frontend
start_frontend() {
    echo ""
    echo "🎨 Starting Frontend (React + Vite)..."
    echo "======================================="

    cd frontend

    # Install dependencies
    echo "📥 Installing dependencies..."
    npm install

    # Start frontend
    echo "✅ Starting Vite dev server on http://localhost:3000"
    echo ""
    npm run dev
}

# Main menu
echo ""
echo "What would you like to do?"
echo "1) Start Backend only"
echo "2) Start Frontend only"
echo "3) Start Both (in separate terminals)"
echo "4) Show project info"
echo ""
read -p "Enter your choice [1-4]: " choice

case $choice in
    1)
        start_backend
        ;;
    2)
        start_frontend
        ;;
    3)
        echo ""
        echo "To start both services, you'll need to:"
        echo ""
        echo "Terminal 1 (Backend):"
        echo "  cd ~/Projects/SmartFair-AI/backend"
        echo "  python3 -m venv venv"
        echo "  source venv/bin/activate"
        echo "  pip install -r requirements.txt"
        echo "  python main.py"
        echo ""
        echo "Terminal 2 (Frontend):"
        echo "  cd ~/Projects/SmartFair-AI/frontend"
        echo "  npm install"
        echo "  npm run dev"
        echo ""
        ;;
    4)
        echo ""
        echo "📊 Project Information"
        echo "======================"
        echo "Name: SmartFair AI"
        echo "Location: $(pwd)"
        echo ""
        echo "📁 Structure:"
        ls -la
        echo ""
        echo "📚 Documentation:"
        echo "  - PRD: $(pwd)/PRD.md"
        echo "  - README: $(pwd)/README.md"
        echo ""
        ;;
    *)
        echo "❌ Invalid choice"
        exit 1
        ;;
esac
