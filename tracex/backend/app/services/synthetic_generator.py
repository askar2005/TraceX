"""Synthetic AML transaction dataset generator (demonstration data only)."""
from datetime import datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
import csv
from pathlib import Path
import random
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.account import Account, RiskLevel
from app.models.transaction import Transaction

SYNTHETIC_BANKS = [
    "SynthTrust National Bank",
    "Meridian Demo Financial",
    "Apex Virtual Clearing",
    "Horizon Synthetic Bank",
    "Crestline Demo Corp Bank",
]
SYNTHETIC_COUNTRIES = ["IN", "SG", "AE", "GB", "US"]
ACCOUNT_TYPES = ["CHECKING", "BUSINESS", "SAVINGS", "ESCROW"]
CHANNELS = ["ONLINE", "WIRE", "RTGS", "NEFT", "SWIFT", "API"]
TX_TYPES = ["WIRE", "TRANSFER", "INTERNAL", "SETTLEMENT"]


def _dec(val: float | int | str) -> Decimal:
    return Decimal(str(val)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


def generate_synthetic_records(
    *,
    num_accounts: int = 35,
    num_normal_transactions: int = 120,
    include_aml_scenarios: bool = True,
    seed: Optional[int] = 42,
) -> tuple[List[dict[str, Any]], List[dict[str, Any]]]:
    """Generate synthetic accounts and transaction dictionaries."""
    rng = random.Random(seed)
    base_time = datetime(2026, 12, 1, 9, 0, 0, tzinfo=timezone.utc)

    accounts: List[dict[str, Any]] = []
    for idx in range(1, num_accounts + 1):
        acc_num = f"SYN-ACC-{idx:04d}"
        accounts.append(
            {
                "account_number": acc_num,
                "account_holder_name": f"Synthetic Entity {idx:03d}",
                "account_type": rng.choice(ACCOUNT_TYPES),
                "bank_name": rng.choice(SYNTHETIC_BANKS),
                "country": rng.choice(SYNTHETIC_COUNTRIES),
            }
        )

    transactions: List[dict[str, Any]] = []
    tx_counter = 1

    def add_tx(
        sender: str,
        receiver: str,
        amount: Decimal,
        tx_time: datetime,
        tx_type: str = "WIRE",
        channel: str = "ONLINE",
        currency: str = "INR",
        status: str = "COMPLETED",
    ) -> None:
        nonlocal tx_counter
        transactions.append(
            {
                "transaction_id": f"SYN-TX-{tx_counter:06d}",
                "sender_account": sender,
                "receiver_account": receiver,
                "amount": amount,
                "currency": currency,
                "transaction_time": tx_time,
                "transaction_type": tx_type,
                "channel": channel,
                "status": status,
            }
        )
        tx_counter += 1

    # 1. Normal background transfers
    acc_nums = [a["account_number"] for a in accounts]
    for _ in range(num_normal_transactions):
        s, r = rng.sample(acc_nums, 2)
        amt = _dec(rng.randint(2500, 75000))
        t = base_time + timedelta(minutes=rng.randint(0, 60 * 24 * 14))
        add_tx(s, r, amt, t, rng.choice(TX_TYPES), rng.choice(CHANNELS))

    if include_aml_scenarios and num_accounts >= 18:
        scenario_base = base_time + timedelta(days=15)

        # Scenario A: Multi-hop Layering Chain (SYN-ACC-0001 -> 0002 -> 0003 -> 0004 -> 0005)
        chain_amt = Decimal("950000.0000")
        chain_nodes = ["SYN-ACC-0001", "SYN-ACC-0002", "SYN-ACC-0003", "SYN-ACC-0004", "SYN-ACC-0005"]
        t_chain = scenario_base
        for i in range(len(chain_nodes) - 1):
            add_tx(
                chain_nodes[i],
                chain_nodes[i + 1],
                chain_amt,
                t_chain,
                "WIRE",
                "RTGS",
            )
            chain_amt = (chain_amt * Decimal("0.96")).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            t_chain += timedelta(minutes=18)

        # Scenario B: Circular / Round-trip (SYN-ACC-0006 -> 0007 -> 0008 -> 0009 -> 0006)
        cycle_nodes = ["SYN-ACC-0006", "SYN-ACC-0007", "SYN-ACC-0008", "SYN-ACC-0009"]
        cycle_amt = Decimal("620000.0000")
        t_cycle = scenario_base + timedelta(hours=4)
        for i in range(len(cycle_nodes)):
            nxt = cycle_nodes[(i + 1) % len(cycle_nodes)]
            add_tx(cycle_nodes[i], nxt, cycle_amt, t_cycle, "WIRE", "SWIFT")
            cycle_amt = (cycle_amt * Decimal("0.975")).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)
            t_cycle += timedelta(minutes=25)

        # Scenario C: Rapid Fund Movement (SYN-ACC-0010 -> SYN-ACC-0011 -> SYN-ACC-0012 in 3 mins, 96%)
        t_rapid = scenario_base + timedelta(hours=8)
        add_tx("SYN-ACC-0010", "SYN-ACC-0011", Decimal("500000.0000"), t_rapid, "WIRE", "RTGS")
        add_tx(
            "SYN-ACC-0011",
            "SYN-ACC-0012",
            Decimal("480000.0000"),
            t_rapid + timedelta(minutes=3),
            "WIRE",
            "RTGS",
        )

        # Scenario D: Fan-In Aggregation into SYN-ACC-0013 from 5 accounts
        t_fan_in = scenario_base + timedelta(hours=12)
        for idx, src in enumerate(["SYN-ACC-0014", "SYN-ACC-0015", "SYN-ACC-0016", "SYN-ACC-0017", "SYN-ACC-0018"]):
            add_tx(src, "SYN-ACC-0013", _dec(145000 + idx * 5000), t_fan_in + timedelta(minutes=idx * 10), "TRANSFER", "NEFT")

        # Scenario E: Fan-Out Distribution from SYN-ACC-0013 to 5 accounts
        if num_accounts >= 24:
            t_fan_out = t_fan_in + timedelta(minutes=65)
            for idx, dst in enumerate(["SYN-ACC-0019", "SYN-ACC-0020", "SYN-ACC-0021", "SYN-ACC-0022", "SYN-ACC-0023"]):
                add_tx("SYN-ACC-0013", dst, _dec(138000 - idx * 2000), t_fan_out + timedelta(minutes=idx * 7), "WIRE", "ONLINE")

    return accounts, transactions


def seed_synthetic_dataset(
    db: Session,
    *,
    num_accounts: int = 35,
    num_normal_transactions: int = 120,
    include_aml_scenarios: bool = True,
    seed: Optional[int] = 42,
) -> Dict[str, int]:
    """Persist synthetic accounts and transactions idempotently."""
    accounts_data, tx_data = generate_synthetic_records(
        num_accounts=num_accounts,
        num_normal_transactions=num_normal_transactions,
        include_aml_scenarios=include_aml_scenarios,
        seed=seed,
    )

    existing_accounts = {
        a.account_number: a
        for a in db.scalars(select(Account)).all()
    }
    created_accounts = 0
    for acc_d in accounts_data:
        if acc_d["account_number"] not in existing_accounts:
            acc = Account(
                account_number=acc_d["account_number"],
                account_holder_name=acc_d["account_holder_name"],
                account_type=acc_d["account_type"],
                bank_name=acc_d["bank_name"],
                country=acc_d["country"],
                risk_level=RiskLevel.LOW,
                risk_score=Decimal("0.00"),
                is_synthetic=True,
            )
            db.add(acc)
            existing_accounts[acc.account_number] = acc
            created_accounts += 1
    db.flush()

    existing_tx_ids = set(db.scalars(select(Transaction.external_tx_id)).all())
    created_txs = 0
    for tx_d in tx_data:
        if tx_d["transaction_id"] in existing_tx_ids:
            continue
        from_acc = existing_accounts[tx_d["sender_account"]]
        to_acc = existing_accounts[tx_d["receiver_account"]]
        tx = Transaction(
            external_tx_id=tx_d["transaction_id"],
            from_account_id=from_acc.id,
            to_account_id=to_acc.id,
            amount=tx_d["amount"],
            currency=tx_d["currency"],
            transaction_type=tx_d["transaction_type"],
            channel=tx_d["channel"],
            transaction_time=tx_d["transaction_time"],
            status=tx_d["status"],
            is_synthetic=True,
        )
        db.add(tx)
        existing_tx_ids.add(tx_d["transaction_id"])
        created_txs += 1

    db.flush()
    return {
        "accounts_created": created_accounts,
        "transactions_created": created_txs,
    }


def export_synthetic_csv(output_path: Path, **kwargs: Any) -> Path:
    _, tx_data = generate_synthetic_records(**kwargs)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "transaction_id",
        "sender_account",
        "receiver_account",
        "amount",
        "currency",
        "transaction_time",
        "transaction_type",
        "channel",
        "status",
    ]
    with output_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        for row in tx_data:
            writer.writerow(
                {
                    "transaction_id": row["transaction_id"],
                    "sender_account": row["sender_account"],
                    "receiver_account": row["receiver_account"],
                    "amount": f"{row['amount']:.2f}",
                    "currency": row["currency"],
                    "transaction_time": row["transaction_time"].isoformat(),
                    "transaction_type": row["transaction_type"],
                    "channel": row["channel"],
                    "status": row["status"],
                }
            )
    return output_path
