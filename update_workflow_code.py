import json
from pathlib import Path

ROOT = Path(__file__).parent
NODE_FILES = {
    "Filter, dedupe + select 10": "normalize.js",
    "Build Gemini request": "build_request.js",
    "Parse analysis + keep going": "parse_analysis.js",
    "Score + rank": "score_rank.js",
    "Build hook-test brief": "build_hooks_request.js",
    "Build downloadable HTML report": "report.js",
}
path = ROOT / "workflow.json"
workflow = json.loads(path.read_text(encoding="utf-8"))
for node in workflow["nodes"]:
    filename = NODE_FILES.get(node["name"])
    if filename:
        node["parameters"]["jsCode"] = (ROOT / "code" / filename).read_text(encoding="utf-8")
        if node["name"] in ("Build Gemini request", "Parse analysis + keep going"):
            node["parameters"]["mode"] = "runOnceForEachItem"
path.write_text(json.dumps(workflow, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print("Synced Code nodes into workflow.json")