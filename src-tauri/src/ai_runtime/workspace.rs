use super::errors::RooError;
use crate::security::WorkspaceGuard;
use std::path::PathBuf;

/// Resolves and validates the workspace directory to pass to the Roo runtime.
/// Strictly reuses Kairo's authoritative WorkspaceGuard.
/// Never substitutes the app directory when no workspace is open.
pub fn resolve_validated_workspace(
    guard: &WorkspaceGuard,
    explicit_path: Option<&str>,
) -> Result<(Option<String>, u64), RooError> {
    if let Some(raw) = explicit_path {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Ok((None, current_generation(guard)));
        }
        let validated: PathBuf = WorkspaceGuard::validate_workspace_root_candidate(trimmed)
            .map_err(|e| RooError::InvalidWorkspace(e.to_string()))?;
        let snapshot = guard.snapshot().ok();
        let generation = snapshot.as_ref().map(|s| s.generation).unwrap_or(0);
        return Ok((Some(WorkspaceGuard::display_path(&validated)), generation));
    }

    match guard.snapshot() {
        Ok(snapshot) => {
            let root = snapshot
                .authorized_roots
                .first()
                .map(|p| WorkspaceGuard::display_path(p));
            Ok((root, snapshot.generation))
        }
        Err(_) => Ok((None, 0)),
    }
}

fn current_generation(guard: &WorkspaceGuard) -> u64 {
    guard.snapshot().map(|s| s.generation).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn returns_none_when_no_workspace_is_open() {
        let guard = WorkspaceGuard::new();
        let (path, gen) = resolve_validated_workspace(&guard, None).unwrap();
        assert!(path.is_none());
        assert_eq!(gen, 0);
    }

    #[test]
    fn rejects_nonexistent_explicit_workspace() {
        let guard = WorkspaceGuard::new();
        let res = resolve_validated_workspace(&guard, Some("C:/__definitely_missing_kairo_dir__"));
        assert!(res.is_err());
    }
}
