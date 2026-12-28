from datetime import datetime
from decimal import Decimal
from typing import Any, List, Literal, Optional
import uuid

from pydantic import BaseModel, ConfigDict, Field


class TransactionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    external_tx_id: str
    from_account_id: uuid.UUID
    to_account_id: uuid.UUID
    from_account_number: Optional[str] = None
    to_account_number: Optional[str] = None
    from_account_holder: Optional[str] = None
    to_account_holder: Optional[str] = None
    amount: Decimal
    currency: str
    transaction_type: str
    channel: str
    transaction_time: datetime
    status: str
    import_batch_id: Optional[uuid.UUID] = None
    is_synthetic: bool
    created_at: datetime


class ImportBatchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    filename: str
    total_records: int
    valid_records: int
    invalid_records: int
    duplicate_records: int
    import_status: str
    error_report: Optional[List[dict[str, Any]]] = None
    created_at: datetime
    analysis_status: Optional[str] = None
    ml_warning: Optional[str] = None
    accounts_identified: Optional[int] = None
    graph_nodes: Optional[int] = None
    graph_edges: Optional[int] = None
    detected_patterns: Optional[dict[str, int]] = None
    alerts_created: Optional[int] = None


class SyntheticGenerateRequest(BaseModel):
    num_accounts: int = 30
    num_normal_transactions: int = 130
    include_aml_scenarios: bool = True
    seed: Optional[int] = 42


class BulkDeleteFilterParams(BaseModel):
    search: Optional[str] = None
    account_number: Optional[str] = None
    transaction_type: Optional[str] = None
    min_amount: Optional[Decimal] = None
    max_amount: Optional[Decimal] = None
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None


class BulkDeleteTransactionsRequest(BaseModel):
    mode: Literal["selected_ids", "all_matching", "all_active"] = "selected_ids"
    transaction_ids: List[str] = Field(default_factory=list)
    excluded_ids: List[str] = Field(default_factory=list)
    filters: Optional[BulkDeleteFilterParams] = None
