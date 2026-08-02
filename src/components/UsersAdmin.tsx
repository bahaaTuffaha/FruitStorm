import { useCallback, useEffect, useState } from 'react';
import type { UserPublic, UserRole } from '../types';
import { api, ApiError } from '../lib/api';

interface UsersAdminProps {
  currentUserId: string;
  onBack: () => void;
}

export function UsersAdmin({ currentUserId, onBack }: UsersAdminProps) {
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('user');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ users: UserPublic[] }>('/api/users');
      setUsers(data.users);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      await api('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername.trim(),
          password: newPassword,
          role: newRole,
        }),
      });
      setNewUsername('');
      setNewPassword('');
      setNewRole('user');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Create failed');
    } finally {
      setCreating(false);
    }
  };

  const handleRoleChange = async (id: string, role: UserRole) => {
    setError(null);
    try {
      await api(`/api/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Update failed');
    }
  };

  const handleResetPassword = async (id: string, username: string) => {
    const password = window.prompt(`New password for ${username}:`);
    if (!password) return;
    setError(null);
    try {
      await api(`/api/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ password }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password update failed');
    }
  };

  const handleDelete = async (id: string, username: string) => {
    if (!window.confirm(`Delete user "${username}" and all their boards?`)) return;
    setError(null);
    try {
      await api(`/api/users/${id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Delete failed');
    }
  };

  return (
    <div className="users-admin">
      <header className="users-admin-header">
        <button type="button" className="ghost-btn" onClick={onBack}>
          ← Boards
        </button>
        <h1>User management</h1>
      </header>

      {error && <div className="auth-error">{error}</div>}

      <form className="users-create-form" onSubmit={handleCreate}>
        <h2>Create user</h2>
        <div className="users-create-row">
          <input
            type="text"
            placeholder="Username"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            required
            minLength={2}
          />
          <input
            type="password"
            placeholder="Password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            minLength={8}
          />
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as UserRole)}
          >
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
          <button type="submit" className="primary-btn" disabled={creating}>
            {creating ? 'Creating…' : 'Add user'}
          </button>
        </div>
      </form>

      <div className="users-table-wrap">
        {loading ? (
          <p className="hint">Loading users…</p>
        ) : (
          <table className="users-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Role</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    {user.username}
                    {user.id === currentUserId ? (
                      <span className="you-badge">you</span>
                    ) : null}
                  </td>
                  <td>
                    <select
                      value={user.role}
                      disabled={user.id === currentUserId}
                      onChange={(e) =>
                        handleRoleChange(user.id, e.target.value as UserRole)
                      }
                    >
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td>{new Date(user.createdAt).toLocaleDateString()}</td>
                  <td className="users-actions">
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => handleResetPassword(user.id, user.username)}
                    >
                      Reset password
                    </button>
                    <button
                      type="button"
                      className="ghost-btn danger"
                      disabled={user.id === currentUserId}
                      onClick={() => handleDelete(user.id, user.username)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
