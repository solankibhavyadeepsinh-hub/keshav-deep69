from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


class ExperimentORM(Base):
    __tablename__ = "experiments"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    project_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    is_preset: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), default="saved", nullable=False, index=True)
    source_label: Mapped[str] = mapped_column(String(120), nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    scenario: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    profile_json: Mapped[str] = mapped_column(Text, nullable=False)
    events_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)

    observations: Mapped[list["ObservationORM"]] = relationship(
        back_populates="experiment",
        cascade="all, delete-orphan",
        order_by="ObservationORM.t_sec",
    )
    decisions: Mapped[list["DecisionHistoryORM"]] = relationship(
        back_populates="experiment",
        cascade="all, delete-orphan",
        order_by="DecisionHistoryORM.t_sec",
    )


class ObservationORM(Base):
    __tablename__ = "synthetic_observations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    experiment_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("experiments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    t_sec: Mapped[float] = mapped_column(Float, nullable=False)
    pitch_err_urad: Mapped[float] = mapped_column(Float, nullable=False)
    yaw_err_urad: Mapped[float] = mapped_column(Float, nullable=False)
    total_angular_err_urad: Mapped[float] = mapped_column(Float, nullable=False)
    fsm_pitch_cmd_urad: Mapped[float] = mapped_column(Float, nullable=False)
    fsm_yaw_cmd_urad: Mapped[float] = mapped_column(Float, nullable=False)
    qpd_offset_x_um: Mapped[float] = mapped_column(Float, nullable=False)
    qpd_offset_y_um: Mapped[float] = mapped_column(Float, nullable=False)
    rx_power_dbm: Mapped[float] = mapped_column(Float, nullable=False)
    scintillation_index: Mapped[float] = mapped_column(Float, nullable=False)
    tracking_state: Mapped[str] = mapped_column(String(32), nullable=False)
    data_valid: Mapped[bool] = mapped_column(Boolean, nullable=False)
    relative_brightness_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    marker_observation_urad: Mapped[float | None] = mapped_column(Float, nullable=True)
    expected_brightness_pct: Mapped[float] = mapped_column(Float, nullable=False)
    expected_marker_urad: Mapped[float] = mapped_column(Float, nullable=False)
    obstruction_active: Mapped[bool] = mapped_column(Boolean, nullable=False)
    observation_available: Mapped[bool] = mapped_column(Boolean, nullable=False)

    experiment: Mapped[ExperimentORM] = relationship(back_populates="observations")


class DecisionHistoryORM(Base):
    __tablename__ = "decision_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    experiment_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("experiments.id", ondelete="CASCADE"), nullable=False, index=True
    )
    t_sec: Mapped[float] = mapped_column(Float, nullable=False)
    decision_state: Mapped[str] = mapped_column(String(32), nullable=False)
    evidence_state: Mapped[str] = mapped_column(String(48), nullable=False)
    recommendation_title: Mapped[str] = mapped_column(String(240), nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    brightness_pct: Mapped[float | None] = mapped_column(Float, nullable=True)
    marker_obs_urad: Mapped[float | None] = mapped_column(Float, nullable=True)
    rule_version: Mapped[str] = mapped_column(String(64), nullable=False)
    pitch_trim_urad: Mapped[float | None] = mapped_column(Float, nullable=True)
    yaw_trim_urad: Mapped[float | None] = mapped_column(Float, nullable=True)
    proposed_residual_urad: Mapped[float | None] = mapped_column(Float, nullable=True)

    experiment: Mapped[ExperimentORM] = relationship(back_populates="decisions")


class BenchmarkRunORM(Base):
    __tablename__ = "benchmark_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    executed_at_iso: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    mode: Mapped[str] = mapped_column(String(32), nullable=False)
    seed: Mapped[int] = mapped_column(Integer, nullable=False)
    batch_size: Mapped[int] = mapped_column(Integer, nullable=False)
    rule_version: Mapped[str] = mapped_column(String(64), nullable=False)
    dataset_description: Mapped[str] = mapped_column(Text, nullable=False)
    total_experiments: Mapped[int] = mapped_column(Integer, nullable=False)
    config_json: Mapped[str] = mapped_column(Text, nullable=False)
    summary_json: Mapped[str] = mapped_column(Text, nullable=False)
    scenario_breakdown_json: Mapped[str] = mapped_column(Text, nullable=False)

    failure_cases: Mapped[list["BenchmarkFailureCaseORM"]] = relationship(
        back_populates="benchmark_run",
        cascade="all, delete-orphan",
    )


class BenchmarkFailureCaseORM(Base):
    __tablename__ = "benchmark_failure_cases"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    benchmark_run_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("benchmark_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    case_id: Mapped[str] = mapped_column(String(64), nullable=False)
    experiment_id: Mapped[str] = mapped_column(String(64), nullable=False)
    scenario: Mapped[str] = mapped_column(String(64), nullable=False)
    timestamp_sec: Mapped[float] = mapped_column(Float, nullable=False)
    expected_interpretation: Mapped[str] = mapped_column(String(32), nullable=False)
    method_a_decision: Mapped[str] = mapped_column(String(32), nullable=False)
    method_b_decision: Mapped[str] = mapped_column(String(32), nullable=False)
    method_b_evidence: Mapped[str] = mapped_column(String(48), nullable=False)
    disagreement_reason: Mapped[str] = mapped_column(Text, nullable=False)
    frame_json: Mapped[str] = mapped_column(Text, nullable=False)

    benchmark_run: Mapped[BenchmarkRunORM] = relationship(back_populates="failure_cases")


class AppSettingORM(Base):
    __tablename__ = "app_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value_json: Mapped[str] = mapped_column(Text, nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)


class ReportSnapshotORM(Base):
    __tablename__ = "report_snapshots"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    title: Mapped[str] = mapped_column(String(220), nullable=False)
    report_type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)
    app_version: Mapped[str] = mapped_column(String(48), nullable=False)
    rule_version: Mapped[str] = mapped_column(String(64), nullable=False)
    reviewer_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    selected_sections_json: Mapped[str] = mapped_column(Text, nullable=False)
    source_experiment_ids_json: Mapped[str] = mapped_column(Text, nullable=False)
    benchmark_run_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    snapshot_json: Mapped[str] = mapped_column(Text, nullable=False)


class UserAccountORM(Base):
    __tablename__ = "user_accounts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    display_name: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    last_login_at: Mapped[str | None] = mapped_column(String(64), nullable=True)

    sessions: Mapped[list["SessionTokenORM"]] = relationship(
        back_populates="user",
        cascade="all, delete-orphan",
    )


class SessionTokenORM(Base):
    __tablename__ = "session_tokens"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("user_accounts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, nullable=False, index=True)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    expires_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    last_seen_at: Mapped[str] = mapped_column(String(64), nullable=False)

    user: Mapped[UserAccountORM] = relationship(back_populates="sessions")


class AuditLogORM(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    timestamp_iso: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    actor_username: Mapped[str] = mapped_column(String(64), nullable=False)
    actor_role: Mapped[str] = mapped_column(String(24), nullable=False)
    action: Mapped[str] = mapped_column(String(48), nullable=False, index=True)
    target_type: Mapped[str] = mapped_column(String(48), nullable=False)
    target_id: Mapped[str | None] = mapped_column(String(80), nullable=True)
    result: Mapped[str] = mapped_column(String(24), nullable=False, index=True)
    detail: Mapped[str] = mapped_column(Text, default="", nullable=False)


class SystemErrorORM(Base):
    __tablename__ = "system_errors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    timestamp_iso: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    source: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)

