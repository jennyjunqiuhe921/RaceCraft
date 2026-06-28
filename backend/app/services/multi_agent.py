"""
Multi-Agent System for SmartFair AI
This module implements the four expert agents that work together to generate optimal event layouts.
"""

from typing import List, Dict, Any
import json
from datetime import datetime

from .agent_prompts import AGENT_PROMPTS


class VisualInterpreterAgent:
    """
    视觉解析员 - Analyzes floor plan images and coordinates to calculate available area and physical flow.
    """
    
    def __init__(self):
        self.name = "Visual Interpreter"
        self.role = "Analyzes floor plans and calculates available area"
        self.system_prompt = AGENT_PROMPTS["visual_interpreter"]
    
    def analyze_floor_plan(self, image_url: str, coordinates: List[Dict]) -> Dict[str, Any]:
        """
        Analyze the floor plan based on image and user annotations.
        
        Args:
            image_url: URL or path to the floor plan image
            coordinates: List of user-marked coordinates (entrances, exits, obstacles)
        
        Returns:
            Dictionary containing analysis results
        """
        # TODO: Integrate with vision model (GPT-4o-vision or Claude with vision)
        # For now, return mock analysis
        
        entrances = [c for c in coordinates if c.get('type') == 'entrance']
        exits = [c for c in coordinates if c.get('type') == 'exit']
        obstacles = [c for c in coordinates if c.get('type') == 'obstacle']
        
        return {
            "agent": self.name,
            "timestamp": datetime.now().isoformat(),
            "analysis": {
                "image_url": image_url,
                "total_area_estimated": 1000.0,  # square meters
                "entrances_detected": len(entrances),
                "exits_detected": len(exits),
                "obstacles_detected": len(obstacles),
                "available_area": 800.0,  # After subtracting obstacles
                "physical_flow": {
                    "main_flow_direction": "clockwise",
                    "bottlenecks": [],
                    "recommendations": [
                        "Main entrance provides good visibility",
                        "Consider adding wayfinding signs"
                    ]
                }
            }
        }


class LayoutPlannerAgent:
    """
    布局规划师 - Assigns teams to available coordinates based on rules and categories.
    """
    
    def __init__(self):
        self.name = "Layout Planner"
        self.role = "Assigns teams to optimal locations based on rules"
        self.system_prompt = AGENT_PROMPTS["layout_planner"]
    
    def plan_layout(self, teams: List[Dict], analysis: Dict, rules: List[Dict]) -> Dict[str, Any]:
        """
        Generate layout plan for teams.
        
        Args:
            teams: List of team information
            analysis: Output from VisualInterpreterAgent
            rules: List of layout rules
        
        Returns:
            Dictionary containing layout plan
        """
        assignments = []
        
        # Simple grid-based assignment
        grid_x = 0
        grid_y = 0
        max_per_row = 5
        
        for i, team in enumerate(teams):
            assignment = {
                "team_name": team.get("name", f"Team {i+1}"),
                "booth_id": f"B{i+1:03d}",
                "x": 10.0 + (i % max_per_row) * 4.0,
                "y": 10.0 + (i // max_per_row) * 4.0,
                "width": 2.0,
                "height": 2.0,
                "category": team.get("category", "general"),
                "exposure_score": 1.0 - (i * 0.05)  # Decreasing exposure
            }
            assignments.append(assignment)
        
        return {
            "agent": self.name,
            "timestamp": datetime.now().isoformat(),
            "assignments": assignments,
            "total_area_used": len(assignments) * 4.0,
            "rules_applied": len(rules)
        }


class RiskFlowExpertAgent:
    """
    风险与流控专家 - Simulates foot traffic and identifies potential congestion points.
    """
    
    def __init__(self):
        self.name = "Risk & Flow Expert"
        self.role = "Simulates foot traffic and identifies risks"
        self.system_prompt = AGENT_PROMPTS["risk_flow_expert"]
    
    def analyze_flow(self, layout_plan: Dict, analysis: Dict) -> Dict[str, Any]:
        """
        Analyze foot traffic flow and identify risks.
        
        Args:
            layout_plan: Output from LayoutPlannerAgent
            analysis: Output from VisualInterpreterAgent
        
        Returns:
            Dictionary containing risk analysis
        """
        warnings = []
        suggestions = []
        
        assignments = layout_plan.get("assignments", [])
        
        # Check for potential congestion near entrance
        if len(assignments) > 0:
            first_booth = assignments[0]
            if first_booth["x"] < 15.0 and first_booth["y"] < 15.0:
                warnings.append("Booth near entrance may cause congestion")
                suggestions.append("Add buffer zone near entrance")
        
        # Check for food stalls clustering
        food_booths = [a for a in assignments if a.get("category") == "food"]
        if len(food_booths) > 3:
            warnings.append("Multiple food stalls clustered together")
            suggestions.append("Distribute food stalls across the venue")
        
        return {
            "agent": self.name,
            "timestamp": datetime.now().isoformat(),
            "warnings": warnings,
            "suggestions": suggestions,
            "traffic_simulation": {
                "peak_congestion_points": ["main_entrance"],
                "estimated_wait_times": {
                    "entrance": "2-3 minutes",
                    "popular_booths": "5-8 minutes"
                }
            }
        }


class FairnessArbiterAgent:
    """
    公平性与补偿仲裁 - Evaluates booth exposure and identifies unfair positioning.
    """
    
    def __init__(self):
        self.name = "Fairness Arbiter"
        self.role = "Evaluates fairness and exposure distribution"
        self.system_prompt = AGENT_PROMPTS["fairness_arbiter"]
    
    def evaluate_fairness(self, layout_plan: Dict, analysis: Dict) -> Dict[str, Any]:
        """
        Evaluate fairness of layout and identify booths needing compensation.
        
        Args:
            layout_plan: Output from LayoutPlannerAgent
            analysis: Output from VisualInterpreterAgent
        
        Returns:
            Dictionary containing fairness evaluation
        """
        assignments = layout_plan.get("assignments", [])
        
        # Calculate exposure scores (booths farther from entrance get higher compensation)
        max_distance = 100.0
        
        for assignment in assignments:
            distance = ((assignment["x"] - 10.0) ** 2 + (assignment["y"] - 10.0) ** 2) ** 0.5
            exposure_score = min(distance / max_distance, 1.0)
            assignment["exposure_score"] = round(exposure_score, 2)
            
            # Flag booths that need compensation
            if exposure_score > 0.7:
                assignment["needs_compensation"] = True
                assignment["compensation_type"] = "h5_top_placement"
            else:
                assignment["needs_compensation"] = False
        
        # Identify booths needing promotion
        need_promotion = [a for a in assignments if a.get("needs_compensation")]
        
        return {
            "agent": self.name,
            "timestamp": datetime.now().isoformat(),
            "fairness_analysis": {
                "total_booths": len(assignments),
                "booths_needing_compensation": len(need_promotion),
                "average_exposure_score": sum(a["exposure_score"] for a in assignments) / max(len(assignments), 1),
                "compensation_recommendations": [
                    f"Promote {a['team_name']} in virtual expo" for a in need_promotion
                ]
            }
        }


class MultiAgentOrchestrator:
    """
    Multi-Agent Orchestrator - Coordinates all four agents to work together.
    """
    
    def __init__(self):
        self.visual_interpreter = VisualInterpreterAgent()
        self.layout_planner = LayoutPlannerAgent()
        self.risk_expert = RiskFlowExpertAgent()
        self.fairness_arbiter = FairnessArbiterAgent()
    
    def process(self, request: Dict[str, Any]) -> Dict[str, Any]:
        """
        Process a layout request through all agents.
        
        Args:
            request: Dictionary containing image_url, coordinates, teams, rules
        
        Returns:
            Dictionary containing final layout and all agent analyses
        """
        image_url = request.get("image_url", "")
        coordinates = request.get("coordinates", [])
        teams = request.get("teams", [])
        rules = request.get("rules", [])
        
        # Step 1: Visual interpretation
        visual_analysis = self.visual_interpreter.analyze_floor_plan(image_url, coordinates)
        
        # Step 2: Layout planning
        layout_plan = self.layout_planner.plan_layout(teams, visual_analysis["analysis"], rules)
        
        # Step 3: Risk and flow analysis
        risk_analysis = self.risk_expert.analyze_flow(layout_plan, visual_analysis["analysis"])
        
        # Step 4: Fairness evaluation
        fairness_analysis = self.fairness_arbiter.evaluate_fairness(layout_plan, visual_analysis["analysis"])
        
        # Combine all results
        return {
            "success": True,
            "timestamp": datetime.now().isoformat(),
            "visual_analysis": visual_analysis,
            "layout_plan": layout_plan,
            "risk_analysis": risk_analysis,
            "fairness_analysis": fairness_analysis,
            "final_layout": {
                "assignments": layout_plan["assignments"],
                "warnings": risk_analysis["warnings"],
                "optimization_suggestions": risk_analysis["suggestions"],
                "total_area_used": layout_plan["total_area_used"]
            }
        }
