use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RooProcessState {
    Stopped,
    Starting,
    Handshaking,
    Ready,
    Busy,
    Stopping,
    Error,
}

impl Default for RooProcessState {
    fn default() -> Self {
        Self::Stopped
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RooCapabilities {
    pub protocol_host: bool,
    #[serde(default)]
    pub agent_host_ready: bool,
    pub agent_execution: bool,
    #[serde(default)]
    pub provider_configured: bool,
    #[serde(default)]
    pub provider_ready: bool,
    #[serde(default)]
    pub task_executing: bool,
    #[serde(default)]
    pub native_tools: bool,
    pub workspace_sync: bool,
    pub cancellation: bool,
    pub health_check: bool,
}

impl Default for RooCapabilities {
    fn default() -> Self {
        Self {
            protocol_host: false,
            agent_host_ready: false,
            agent_execution: false,
            provider_configured: false,
            provider_ready: false,
            task_executing: false,
            native_tools: false,
            workspace_sync: false,
            cancellation: false,
            health_check: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RooRuntimeStatus {
    pub state: RooProcessState,
    pub pid: Option<u32>,
    pub runtime_version: Option<String>,
    pub protocol_version: Option<u32>,
    pub started_at: Option<u64>,
    pub active_workspace: Option<String>,
    pub workspace_generation: u64,
    pub last_heartbeat: Option<u64>,
    pub error: Option<String>,
    pub capabilities: RooCapabilities,
}

impl Default for RooRuntimeStatus {
    fn default() -> Self {
        Self {
            state: RooProcessState::Stopped,
            pid: None,
            runtime_version: None,
            protocol_version: None,
            started_at: None,
            active_workspace: None,
            workspace_generation: 0,
            last_heartbeat: None,
            error: None,
            capabilities: RooCapabilities::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RooCommandAck {
    pub accepted: bool,
    pub message_id: String,
    pub message_type: Option<String>,
    pub agent_ready: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RooCancelAck {
    pub cancelled: bool,
    pub operation_id: Option<String>,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RooHealthPong {
    pub session_id: Option<String>,
    pub timestamp: u64,
    pub active_workspace: Option<String>,
    pub capabilities: RooCapabilities,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RooProviderValidationResult {
    pub reachable: bool,
    pub provider: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub models_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}
