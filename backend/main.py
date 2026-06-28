"""
SmartFair AI - Backend API
FastAPI backend for the SmartFair AI hackathon project
"""

from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel
from typing import List, Optional, Dict, Any
import io
import json
import uvicorn
from dotenv import load_dotenv
import os

# Load environment variables
load_dotenv()

from app.services.orchestrator import orchestrator
from app.services import history_store, prompt_store

# Initialize FastAPI app
app = FastAPI(
    title="SmartFair AI API",
    description="Backend API for SmartFair AI - Intelligent Event Layout Planning",
    version="1.0.0"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify exact origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Data Models
class Coordinate(BaseModel):
    x: float
    y: float
    type: str  # "entrance", "exit", "obstacle"
    label: Optional[str] = None

class TeamInfo(BaseModel):
    name: str
    description: str
    category: str  # "food", "tech", "retail", etc.
    video_url: Optional[str] = None

class LayoutRequest(BaseModel):
    coordinates: List[Coordinate]
    teams: List[TeamInfo]
    rules: List[str] = []
    image_width: int = 800
    image_height: int = 600
    image_base64: Optional[str] = None

class BoothAssignment(BaseModel):
    team_name: str
    booth_id: str
    x: float
    y: float
    width: float = 2.0
    height: float = 2.0
    exposure_score: float

class LayoutResponse(BaseModel):
    assignments: List[BoothAssignment]
    warnings: List[str]
    optimization_suggestions: List[str]
    total_area_used: float

# API Routes
@app.get("/")
async def root():
    return {
        "message": "Welcome to SmartFair AI API",
        "version": "1.0.0",
        "status": "running"
    }

@app.get("/health")
async def health_check():
    return {"status": "healthy"}

@app.post("/api/upload-image")
async def upload_image(file: UploadFile = File(...)):
    """
    Upload venue floor plan image
    """
    try:
        # Validate file type
        allowed_types = ["image/jpeg", "image/png", "image/jpg"]
        if file.content_type not in allowed_types:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid file type. Allowed: {allowed_types}"
            )
        
        # Read image content
        contents = await file.read()
        
        # TODO: Process image (save to storage, analyze with vision model)
        # For now, return success with file info
        return {
            "success": True,
            "filename": file.filename,
            "content_type": file.content_type,
            "size": len(contents),
            "message": "Image uploaded successfully"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/annotations", response_model=Dict[str, Any])
async def save_annotations(coordinates: List[Coordinate]):
    """
    Save coordinate annotations (entrances, exits, obstacles)
    """
    try:
        # TODO: Store annotations and process with multi-agent system
        return {
            "success": True,
            "annotations_count": len(coordinates),
            "annotations": coordinates,
            "message": "Annotations saved successfully"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

def _request_to_dict(request: LayoutRequest) -> Dict[str, Any]:
    return {
        "coordinates": [c.model_dump() for c in request.coordinates],
        "teams": [t.model_dump() for t in request.teams],
        "rules": request.rules,
        "image_width": request.image_width,
        "image_height": request.image_height,
        "image_base64": request.image_base64,
    }


@app.post("/api/generate-layout")
async def generate_layout(request: LayoutRequest):
    """
    Generate an optimal booth layout via the Claude-backed multi-agent system.
    Returns the final layout only (no streaming).
    """
    try:
        layout = await orchestrator.run(_request_to_dict(request))
        return layout
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/generate-layout/stream")
async def generate_layout_stream(request: LayoutRequest):
    """
    Stream the multi-agent reasoning as Server-Sent Events so the frontend can
    show the agents thinking (and arguing) in real time.
    """
    req = _request_to_dict(request)

    async def event_source():
        try:
            async for event in orchestrator.run_stream(req):
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        except Exception as e:  # noqa: BLE001
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

    return StreamingResponse(
        event_source(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/import-teams")
async def import_teams(file: UploadFile = File(...)):
    """
    Import team information from an Excel/CSV file.
    Recognized columns (case-insensitive): name, description, category, video url.
    """
    try:
        contents = await file.read()
        try:
            import pandas as pd
        except Exception:
            raise HTTPException(
                status_code=500,
                detail="pandas/openpyxl not installed on the server",
            )

        buffer = io.BytesIO(contents)
        filename = (file.filename or "").lower()
        if filename.endswith(".csv"):
            df = pd.read_csv(buffer)
        else:
            df = pd.read_excel(buffer)

        # Normalize column names for flexible matching.
        cols = {str(c).strip().lower(): c for c in df.columns}

        def pick(row, *names, default=""):
            for n in names:
                if n in cols:
                    value = row[cols[n]]
                    if pd.notna(value):
                        return str(value).strip()
            return default

        teams = []
        for _, row in df.iterrows():
            name = pick(row, "team name", "name", "队伍名", "队伍", default="")
            if not name:
                continue
            teams.append(
                {
                    "name": name,
                    "description": pick(
                        row, "description", "product", "产品介绍", "简介"
                    ),
                    "category": pick(row, "category", "type", "类别", default="general"),
                    "videoUrl": pick(row, "video url", "video", "视频地址", "视频")
                    or None,
                }
            )

        return {
            "success": True,
            "filename": file.filename,
            "teams_imported": len(teams),
            "teams": teams,
            "message": "Teams imported successfully",
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

class HistoryRecordIn(BaseModel):
    title: Optional[str] = None
    teams: List[Dict[str, Any]] = []
    rules: List[str] = []
    layout: Dict[str, Any]
    image_base64: Optional[str] = None


@app.post("/api/history")
async def add_history(record: HistoryRecordIn):
    """Save a generated layout plan to history."""
    try:
        return history_store.add(record.model_dump())
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/history")
async def list_history():
    """List saved layout plans (most recent first)."""
    return {"records": history_store.list_all()}


@app.get("/api/history/{record_id}")
async def get_history(record_id: str):
    record = history_store.get(record_id)
    if not record:
        raise HTTPException(status_code=404, detail="History record not found")
    return record


@app.delete("/api/history/{record_id}")
async def delete_history(record_id: str):
    history_store.delete(record_id)
    return {"success": True}


@app.delete("/api/history")
async def clear_history():
    history_store.clear()
    return {"success": True}


# ---------------------------------------------------------------------------
# Prompt management (4 agents)
# ---------------------------------------------------------------------------

@app.get("/api/prompts")
async def list_prompts():
    return prompt_store.get_all()


@app.get("/api/prompts/{agent_key}")
async def get_prompt(agent_key: str):
    all_prompts = prompt_store.get_all()
    if agent_key not in all_prompts:
        raise HTTPException(status_code=404, detail="Agent not found")
    return {"agent_key": agent_key, "prompt": all_prompts[agent_key]}


@app.put("/api/prompts/{agent_key}")
async def update_prompt(agent_key: str, body: Dict[str, Any]):
    all_prompts = prompt_store.get_all()
    if agent_key not in all_prompts:
        raise HTTPException(status_code=404, detail="Agent not found")
    prompt_text = str(body.get("prompt", ""))
    prompt_store.set(agent_key, prompt_text)
    orchestrator.reload_prompts()
    return {"agent_key": agent_key, "prompt": prompt_text, "updated": True}


@app.post("/api/prompts/reset")
async def reset_all_prompts():
    prompt_store.reset()
    orchestrator.reload_prompts()
    return {"reset": True, "prompts": prompt_store.get_all()}


@app.post("/api/prompts/reset/{agent_key}")
async def reset_one_prompt(agent_key: str):
    all_prompts = prompt_store.get_all()
    if agent_key not in all_prompts:
        raise HTTPException(status_code=404, detail="Agent not found")
    prompt_store.reset(agent_key)
    orchestrator.reload_prompts()
    return {
        "agent_key": agent_key,
        "prompt": prompt_store.get(agent_key),
        "reset": True,
    }


@app.get("/api/agents/status")
async def get_agents_status():
    """
    Get status of all multi-agents
    """
    return {
        "agents": [
            {"name": "Visual Interpreter", "status": "ready"},
            {"name": "Layout Planner", "status": "ready"},
            {"name": "Risk & Flow Expert", "status": "ready"},
            {"name": "Fairness Arbiter", "status": "ready"}
        ]
    }

if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=True
    )
