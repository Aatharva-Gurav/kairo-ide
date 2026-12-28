use serde::Serialize;
use std::fmt;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RooErrorPayload {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone)]
pub enum RooError {
    AlreadyRunning,
    NotRunning,
    ProcessSpawnFailed(String),
    HandshakeFailed(String),
    ProtocolError(String),
    Timeout(String),
    InvalidMessage(String),
    InvalidWorkspace(String),
    CapabilityUnavailable(String),
    IoError(String),
    Internal(String),
}

impl RooError {
    pub fn code(&self) -> &'static str {
        match self {
            RooError::AlreadyRunning => "ALREADY_RUNNING",
            RooError::NotRunning => "NOT_RUNNING",
            RooError::ProcessSpawnFailed(_) => "PROCESS_SPAWN_FAILED",
            RooError::HandshakeFailed(_) => "HANDSHAKE_FAILED",
            RooError::ProtocolError(_) => "PROTOCOL_ERROR",
            RooError::Timeout(_) => "TIMEOUT",
            RooError::InvalidMessage(_) => "INVALID_MESSAGE",
            RooError::InvalidWorkspace(_) => "INVALID_WORKSPACE",
            RooError::CapabilityUnavailable(_) => "CAPABILITY_UNAVAILABLE",
            RooError::IoError(_) => "IO_ERROR",
            RooError::Internal(_) => "INTERNAL_ERROR",
        }
    }

    pub fn to_payload(&self) -> RooErrorPayload {
        RooErrorPayload {
            code: self.code().to_string(),
            message: self.to_string(),
        }
    }
}

impl fmt::Display for RooError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            RooError::AlreadyRunning => write!(f, "Roo runtime process is already running."),
            RooError::NotRunning => write!(f, "Roo runtime process is not running."),
            RooError::ProcessSpawnFailed(msg) => write!(f, "Failed to spawn Roo runtime host: {}", msg),
            RooError::HandshakeFailed(msg) => write!(f, "Roo runtime handshake failed: {}", msg),
            RooError::ProtocolError(msg) => write!(f, "Roo runtime protocol error: {}", msg),
            RooError::Timeout(msg) => write!(f, "Roo runtime operation timed out: {}", msg),
            RooError::InvalidMessage(msg) => write!(f, "Invalid Roo message: {}", msg),
            RooError::InvalidWorkspace(msg) => write!(f, "Invalid workspace path: {}", msg),
            RooError::CapabilityUnavailable(msg) => write!(f, "{}", msg),
            RooError::IoError(msg) => write!(f, "Roo runtime I/O error: {}", msg),
            RooError::Internal(msg) => write!(f, "Internal Roo supervisor error: {}", msg),
        }
    }
}

impl std::error::Error for RooError {}

impl From<RooError> for String {
    fn from(err: RooError) -> Self {
        serde_json::to_string(&err.to_payload()).unwrap_or_else(|_| err.to_string())
    }
}
