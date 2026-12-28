from dataclasses import dataclass, field
from typing import Any, Dict, List


@dataclass
class DetectionFinding:
    pattern_type: str  # LAYERING | CIRCULAR | RAPID_MOVEMENT | FAN_IN | FAN_OUT | ANOMALY
    primary_account: str
    accounts: List[str]
    transaction_ids: List[str]
    raw_score: float  # 0.0 to 100.0 normalized component score
    description: str
    evidence: Dict[str, Any]
    algorithm_version: str
    missing_information: List[str] = field(default_factory=list)
    legitimate_explanations: List[str] = field(default_factory=list)
