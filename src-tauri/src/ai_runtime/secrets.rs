use super::errors::RooError;
use keyring::{Entry, Error as KeyringError};

const DEFAULT_KEYRING_SERVICE: &str = "com.kairo.ide.roo";
const MAX_KEY_LEN: usize = 128;
const MAX_VALUE_LEN: usize = 16_384;

/// Persistent OS-keychain-backed secret store for Roo provider credentials.
///
/// Backed by the maintained `keyring` crate:
/// - Windows: Credential Manager (`windows-native`)
/// - macOS: Keychain Services (`apple-native`)
/// - Linux: Secret Service (`sync-secret-service`)
///
/// Security guarantees:
/// - Never writes secrets to plaintext JSON files (`secrets.json`) or `localStorage`.
/// - Never falls back silently to insecure plaintext storage when OS keychain is unavailable.
/// - Never logs secret values or includes them in `RooRuntimeStatus`, errors, or `kairo-ai://message`.
/// - Strictly scoped to validated keys and the Kairo/Roo keyring service namespace.
pub struct RooSecretStore {
    service: String,
}

impl Default for RooSecretStore {
    fn default() -> Self {
        Self::new()
    }
}

impl RooSecretStore {
    pub fn new() -> Self {
        Self::with_service(DEFAULT_KEYRING_SERVICE)
    }

    pub fn with_service(service: impl Into<String>) -> Self {
        Self {
            service: service.into(),
        }
    }

    pub fn backend_name(&self) -> &'static str {
        #[cfg(target_os = "windows")]
        {
            "windows-credential-manager"
        }
        #[cfg(target_os = "macos")]
        {
            "macos-keychain"
        }
        #[cfg(target_os = "linux")]
        {
            "linux-secret-service"
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
        {
            "unsupported"
        }
    }

    pub fn validate_key(key: &str) -> Result<String, RooError> {
        let trimmed = key.trim();
        if trimmed.is_empty() || trimmed.len() > MAX_KEY_LEN {
            return Err(RooError::InvalidMessage(
                "Secret key must be between 1 and 128 characters.".to_string(),
            ));
        }
        if !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.' | ':'))
        {
            return Err(RooError::InvalidMessage(
                "Secret key contains disallowed characters.".to_string(),
            ));
        }
        Ok(trimmed.to_string())
    }

    fn entry(&self, key: &str) -> Result<Entry, RooError> {
        let valid_key = Self::validate_key(key)?;
        Entry::new(&self.service, &valid_key).map_err(|e| {
            RooError::Internal(format!(
                "SECRET_STORAGE_UNAVAILABLE: OS keychain initialization failed ({}).",
                e
            ))
        })
    }

    pub fn get(&self, key: &str) -> Result<Option<String>, RooError> {
        let entry = self.entry(key)?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(KeyringError::NoEntry) => Ok(None),
            Err(e) => Err(RooError::Internal(format!(
                "SECRET_STORAGE_ERROR: Failed to read credential from OS keychain ({}).",
                e
            ))),
        }
    }

    pub fn store(&self, key: &str, value: &str) -> Result<(), RooError> {
        if value.len() > MAX_VALUE_LEN {
            return Err(RooError::InvalidMessage(
                "Secret value exceeds maximum allowed length.".to_string(),
            ));
        }
        let entry = self.entry(key)?;
        entry.set_password(value).map_err(|e| {
            RooError::Internal(format!(
                "SECRET_STORAGE_ERROR: Failed to store credential in OS keychain ({}).",
                e
            ))
        })
    }

    pub fn delete(&self, key: &str) -> Result<(), RooError> {
        let entry = self.entry(key)?;
        match entry.delete_credential() {
            Ok(()) | Err(KeyringError::NoEntry) => Ok(()),
            Err(e) => Err(RooError::Internal(format!(
                "SECRET_STORAGE_ERROR: Failed to delete credential from OS keychain ({}).",
                e
            ))),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_secret_keys() {
        let store = RooSecretStore::with_service("com.kairo.ide.roo.test-invalid");
        assert!(store.store("", "x").is_err());
        assert!(store.store("bad key with spaces", "x").is_err());
        assert!(store.store("bad/../key", "x").is_err());
    }

    #[test]
    fn stores_retrieves_updates_and_deletes_secrets_in_os_keychain() {
        let test_service = format!("com.kairo.ide.roo.test.{}", uuid::Uuid::new_v4());
        let store = RooSecretStore::with_service(&test_service);
        let key = "stage7_test_key";

        // Clean up defensively before and after test.
        let _ = store.delete(key);
        assert_eq!(store.get(key).unwrap(), None);

        store.store(key, "val-one").unwrap();
        assert_eq!(store.get(key).unwrap().as_deref(), Some("val-one"));

        store.store(key, "val-two").unwrap();
        assert_eq!(store.get(key).unwrap().as_deref(), Some("val-two"));

        store.delete(key).unwrap();
        assert_eq!(store.get(key).unwrap(), None);
        // Deleting a missing key must be idempotent.
        store.delete(key).unwrap();
    }
}
