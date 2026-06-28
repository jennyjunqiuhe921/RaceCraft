# SmartFair AI 🏛️

> **智能游园全流程策划助手** - Intelligent Event Layout Planning Assistant

## 📋 Overview

SmartFair AI is an AI-powered event layout planning tool that transforms hand-drawn venue floor plans into optimized booth layouts using multi-agent collaboration. Built for hackathon projects with FastAPI + React + Tailwind CSS.

## ✨ Features

- 🎨 **Interactive Image Annotation** - Mark entrances, exits, and obstacles on floor plans
- 🤖 **Multi-Agent System** - 4 AI agents working together (Visual Interpreter, Layout Planner, Risk Expert, Fairness Arbiter)
- 📊 **Smart Layout Generation** - AI-generated optimal booth placement
- 🎯 **Fairness Compensation** - Automatically promotes poorly-positioned booths in virtual expo
- 📱 **Excel Import** - Easy team list import
- 🌐 **Virtual Expo Generation** - Auto-generated H5 pages

## 🏗️ Tech Stack

### Backend
- **FastAPI** - Modern Python web framework
- **Pydantic** - Data validation
- **Multi-Agent Framework** - Custom orchestration
- **OpenAI/Anthropic APIs** - LLM integration

### Frontend
- **React 18** - UI library
- **TypeScript** - Type safety
- **Tailwind CSS** - Styling
- **Vite** - Build tool
- **Canvas API** - Image annotation
- **React Dropzone** - File uploads
- **XLSX** - Excel parsing

## 📁 Project Structure

```
SmartFair-AI/
├── PRD.md                          # Product Requirements Document
├── README.md                       # This file
├── backend/                        # FastAPI backend
│   ├── main.py                    # API entry point
│   ├── requirements.txt           # Python dependencies
│   ├── .env.example              # Environment variables template
│   ├── app/
│   │   ├── api/                   # API routes
│   │   ├── core/                  # Core configuration
│   │   ├── models/                # Data models
│   │   ├── services/              # Business logic
│   │   │   └── multi_agent.py    # Multi-agent system
│   │   └── utils/                 # Utilities
│   └── tests/                      # Backend tests
└── frontend/                       # React frontend
    ├── package.json               # Node dependencies
    ├── vite.config.ts             # Vite configuration
    ├── tailwind.config.js         # Tailwind configuration
    ├── index.html                 # HTML entry point
    └── src/
        ├── main.tsx              # React entry point
        ├── App.tsx               # Main app component
        ├── components/           # React components
        │   ├── ImageUploader.tsx
        │   ├── CanvasAnnotator.tsx
        │   ├── TeamImporter.tsx
        │   ├── LayoutGenerator.tsx
        │   └── AgentStatus.tsx
        ├── pages/                # Page components
        ├── services/             # API services
        ├── utils/                # Utility functions
        └── styles/               # Global styles
```

## 🚀 Quick Start

### Prerequisites
- Python 3.9+
- Node.js 18+
- npm or yarn

### Backend Setup

```bash
cd backend

# Create virtual environment
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Copy environment template
cp .env.example .env

# Edit .env and add your API keys
# OPENAI_API_KEY=your_key_here
# ANTHROPIC_API_KEY=your_key_here

# Run the server
python main.py
```

Backend will be available at: `http://localhost:8000`

API documentation: `http://localhost:8000/docs`

### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Run development server
npm run dev
```

Frontend will be available at: `http://localhost:3000`

## 🎯 Usage Workflow

### 1. Upload Floor Plan
- Click "Upload Floor Plan" or drag and drop
- Supports PNG, JPG, JPEG
- Can be hand-drawn or professional architectural drawings

### 2. Annotate Venue
- Select annotation type (Entrance/Exit/Obstacle)
- Click on the image to mark locations
- Visual feedback with color-coded markers

### 3. Import Teams
- Upload Excel file (.xlsx, .xls)
- Or add teams manually
- Each team has: name, description, category, video URL

### 4. Generate AI Layout
- Click "Generate Layout with AI"
- Watch the 4 agents work in real-time
- Get optimized booth assignments
- View warnings and suggestions
- Export results

## 🤖 Multi-Agent System

### Agent 1: Visual Interpreter 👁️
- Analyzes floor plan images
- Identifies spatial features
- Calculates available area
- Maps physical flow patterns

### Agent 2: Layout Planner 📐
- Assigns teams to optimal positions
- Applies business rules
- Optimizes space utilization
- Considers category clustering

### Agent 3: Risk & Flow Expert ⚠️
- Simulates foot traffic
- Identifies congestion points
- Predicts wait times
- Suggests flow improvements

### Agent 4: Fairness Arbiter ⚖️
- Evaluates booth exposure
- Identifies disadvantaged positions
- Recommends compensation
- Ensures fair visibility

## 🛠️ Development

### Running Tests

```bash
# Backend tests
cd backend
pytest

# Frontend tests
cd frontend
npm test
```

### Building for Production

```bash
# Frontend build
cd frontend
npm run build

# Backend deployment
cd backend
# Use gunicorn or uvicorn for production
uvicorn main:app --host 0.0.0.0 --port 8000
```

## 📝 API Endpoints

- `GET /` - API root
- `GET /health` - Health check
- `POST /api/upload-image` - Upload floor plan
- `POST /api/annotations` - Save annotations
- `POST /api/generate-layout` - Generate AI layout
- `POST /api/import-teams` - Import team list
- `GET /api/agents/status` - Get agent status

## 🎨 Customization

### Adding New Annotation Types
Edit `backend/main.py` and `frontend/src/components/CanvasAnnotator.tsx`

### Modifying Multi-Agent Logic
Edit `backend/app/services/multi_agent.py`

### Styling Changes
- Tailwind config: `frontend/tailwind.config.js`
- Global styles: `frontend/src/styles/index.css`

## 📄 License

MIT License - See LICENSE file for details

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## 📞 Support

For issues and questions, please open an issue on GitHub.

---

**Built with ❤️ for Hackathon 2026**
