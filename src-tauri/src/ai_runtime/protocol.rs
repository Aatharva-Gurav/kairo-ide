use super::errors::RooError;
use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const ROO_RUNTIME_PROTOCOL: &str = "kairo-ai-runtime";
pub const ROO_RUNTIME_PROTOCOL_VERSION: u32 = 1;
pub const MAX_PROTOCOL_LINE_BYTES: usize = 33_554_432; // 32 MiB

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeEnvelope {
    pub protocol: String,
    pub version: u32,
    pub id: String,
    pub msg_type: String,
    #[serde(default)]
    pub correlation_id: Option<String>,
    #[serde(default)]
    pub payload: Value,
}

impl RuntimeEnvelope {
    pub fn new(msg_type: &str, id: String, payload: Value, correlation_id: Option<String>) -> Self {
        Self {
            protocol: ROO_RUNTIME_PROTOCOL.to_string(),
            version: ROO_RUNTIME_PROTOCOL_VERSION,
            id,
            msg_type: msg_type.to_string(),
            correlation_id,
            payload,
        }
    }

    pub fn validate(&self) -> Result<(), RooError> {
        if self.protocol != ROO_RUNTIME_PROTOCOL {
            return Err(RooError::ProtocolError(format!(
                "Invalid protocol identifier: '{}'",
                self.protocol
            )));
        }
        if self.version != ROO_RUNTIME_PROTOCOL_VERSION {
            return Err(RooError::ProtocolError(format!(
                "Unsupported protocol version: {} (expected {})",
                self.version, ROO_RUNTIME_PROTOCOL_VERSION
            )));
        }
        if self.msg_type.trim().is_empty() {
            return Err(RooError::ProtocolError("Empty msgType".to_string()));
        }
        if self.id.trim().is_empty() {
            return Err(RooError::ProtocolError("Empty message id".to_string()));
        }
        Ok(())
    }

    pub fn parse_line(line: &str) -> Result<Self, RooError> {
        if line.len() > MAX_PROTOCOL_LINE_BYTES {
            return Err(RooError::ProtocolError(format!(
                "Protocol line exceeds max size of {} bytes",
                MAX_PROTOCOL_LINE_BYTES
            )));
        }
        let env: RuntimeEnvelope = serde_json::from_str(line)
            .map_err(|e| RooError::ProtocolError(format!("Malformed JSON line: {}", e)))?;
        env.validate()?;
        Ok(env)
    }

    pub fn to_json_line(&self) -> Result<String, RooError> {
        let mut s = serde_json::to_string(self)
            .map_err(|e| RooError::ProtocolError(format!("Serialization error: {}", e)))?;
        if s.len() > MAX_PROTOCOL_LINE_BYTES {
            return Err(RooError::ProtocolError(format!(
                "Outbound message exceeds max size of {} bytes",
                MAX_PROTOCOL_LINE_BYTES
            )));
        }
        s.push('\n');
        Ok(s)
    }
}

/// Validates that an outbound Roo WebviewMessage is a JSON object with a non-empty string `type`.
pub fn validate_roo_webview_message(msg: &Value) -> Result<String, RooError> {
    let obj = msg
        .as_object()
        .ok_or_else(|| RooError::InvalidMessage("Expected a JSON object.".to_string()))?;
    let msg_type = obj
        .get("type")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            RooError::InvalidMessage("AI message must include a non-empty string 'type'.".to_string())
        })?;
    Ok(msg_type.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn round_trips_valid_envelope() {
        let env = RuntimeEnvelope::new("runtime.hello", "id-1".to_string(), json!({}), None);
        let line = env.to_json_line().unwrap();
        let parsed = RuntimeEnvelope::parse_line(line.trim_end()).unwrap();
        assert_eq!(parsed.msg_type, "runtime.hello");
        assert_eq!(parsed.id, "id-1");
        assert_eq!(parsed.version, ROO_RUNTIME_PROTOCOL_VERSION);
    }

    #[test]
    fn rejects_wrong_protocol_and_version() {
        let bad_proto = r#"{"protocol":"wrong","version":1,"id":"1","msgType":"health.ping","payload":{}}"#;
        assert!(RuntimeEnvelope::parse_line(bad_proto).is_err());

        let bad_ver = r#"{"protocol":"kairo-ai-runtime","version":99,"id":"1","msgType":"health.ping","payload":{}}"#;
        assert!(RuntimeEnvelope::parse_line(bad_ver).is_err());
    }

    #[test]
    fn accepts_payload_larger_than_1_mib_and_within_limit() {
        let big_text = "x".repeat(1_500_000);
        let env = RuntimeEnvelope::new(
            "event.forward",
            "id-big".to_string(),
            json!({ "type": "state", "text": big_text }),
            None,
        );
        let line = env.to_json_line().unwrap();
        assert!(line.len() > 1_048_576);
        assert!(line.len() < MAX_PROTOCOL_LINE_BYTES);
        let parsed = RuntimeEnvelope::parse_line(line.trim_end()).unwrap();
        assert_eq!(parsed.id, "id-big");
        assert_eq!(
            parsed.payload.get("text").and_then(|v| v.as_str()).map(str::len),
            Some(1_500_000)
        );
    }

    #[test]
    fn rejects_malformed_json_and_oversized_lines() {
        assert!(RuntimeEnvelope::parse_line("{broken").is_err());
        let huge = "a".repeat(MAX_PROTOCOL_LINE_BYTES + 1);
        assert!(RuntimeEnvelope::parse_line(&huge).is_err());
    }

    #[test]
    fn validates_roo_webview_message_shape() {
        assert_eq!(
            validate_roo_webview_message(&json!({ "type": "webviewDidLaunch" })).unwrap(),
            "webviewDidLaunch"
        );
        assert!(validate_roo_webview_message(&json!({ "foo": "bar" })).is_err());
        assert!(validate_roo_webview_message(&json!({ "type": "" })).is_err());
        assert!(validate_roo_webview_message(&json!("string")).is_err());
    }
}
