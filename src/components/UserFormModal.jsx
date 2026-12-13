'use client';

import { useState, useEffect } from 'react';
import SmartSelect from "@/components/ui/SmartSelect";
import { defaultEntityFor, isMultiEntityRole } from "@/lib/entities";

const ROLES = ['sales', 'reception', 'surgery', 'admin', 'counsellor', 'stock', 'hr', 'hr-admin'];
const BRANCHES = ['Delhi', 'Mumbai', 'Hyderabad', 'Noida', 'Gurgaon', 'All'];

export default function UserFormModal({ isOpen, onClose, user = null, onSuccess }) {
  const isEditMode = !!user;

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'sales',
    branch: 'All',
    entity: 'RYAN',
  });

  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (user) {
      setFormData({
        name: user.name || '',
        email: user.email || '',
        password: '',
        role: user.role || 'sales',
        branch: user.branch || 'All',
        entity: user.entity || defaultEntityFor({ role: user.role, branch: user.branch }),
      });
    } else {
      setFormData({
        name: '',
        email: '',
        password: '',
        role: 'sales',
        branch: 'All',
        entity: 'RYAN',
      });
    }
    setError('');
  }, [user, isOpen]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
      // Books default follows the branch: Mumbai → La Dolce, otherwise Ryan Medihub.
      ...(name === 'branch' ? { entity: value === 'Mumbai' ? 'LADOLCE' : 'RYAN' } : {}),
    });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const endpoint = isEditMode
        ? '/api/admin/users/update-user'
        : '/api/admin/users/create-user';

      const payload = isEditMode
        ? {
            userId: user._id,
            name: formData.name,
            email: formData.email,
            role: formData.role,
            branch: formData.branch,
            ...(!isMultiEntityRole(formData.role) && { entity: formData.entity }),
            ...(formData.password && { password: formData.password }),
          }
        : {
            name: formData.name,
            email: formData.email,
            password: formData.password,
            role: formData.role,
            branch: formData.branch,
            ...(!isMultiEntityRole(formData.role) && { entity: formData.entity }),
          };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.message || 'Operation failed');
        setLoading(false);
        return;
      }

      if (onSuccess) {
        onSuccess(data.message);
      }

      onClose();

    } catch (error) {
      console.error('Form submission error:', error);
      setError('An unexpected error occurred');
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 overlay-in bg-gray-950/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <h2 className="text-xl font-semibold tracking-tight text-gray-900">
            {isEditMode ? 'Edit User' : 'Create New User'}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded">
              <p className="text-sm text-red-800">{error}</p>
            </div>
          )}

          {isEditMode && (
            <div className="p-4 bg-blue-50 border border-blue-200 rounded">
              <p className="text-sm text-blue-800">
                ℹ️ Leave password field empty to keep current password.
                Changing password will log user out from all devices.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="name" className="block text-[13px] font-medium text-gray-700 mb-1.5">
              Full Name *
            </label>
            <input
              type="text"
              id="name"
              name="name"
              required
              value={formData.name}
              onChange={handleChange}
              className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
              placeholder="Enter full name"
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-[13px] font-medium text-gray-700 mb-1.5">
              Email Address *
            </label>
            <input
              type="email"
              id="email"
              name="email"
              required
              value={formData.email}
              onChange={handleChange}
              className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
              placeholder="user@example.com"
              disabled={loading}
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-[13px] font-medium text-gray-700 mb-1.5">
              Password {isEditMode ? '(leave empty to keep current)' : '*'}
            </label>
            <input
              type="password"
              id="password"
              name="password"
              required={!isEditMode}
              minLength={6}
              value={formData.password}
              onChange={handleChange}
              className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
              placeholder={isEditMode ? "Leave empty to keep current password" : "Minimum 6 characters"}
              disabled={loading}
            />
            <p className="text-xs text-gray-500 mt-1">Minimum 6 characters</p>
          </div>

          <div>
            <label htmlFor="role" className="block text-[13px] font-medium text-gray-700 mb-1.5">
              Role *
            </label>
            <SmartSelect
              id="role"
              name="role"
              required
              value={formData.role}
              onChange={handleChange}
              className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
              disabled={loading}
            >
              {ROLES.map((role) => (
                <option key={role} value={role}>
                  {role.charAt(0).toUpperCase() + role.slice(1)}
                </option>
              ))}
            </SmartSelect>
          </div>

          <div>
            <label htmlFor="branch" className="block text-[13px] font-medium text-gray-700 mb-1.5">
              Branch *
            </label>
            <SmartSelect
              id="branch"
              name="branch"
              required
              value={formData.branch}
              onChange={handleChange}
              className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
              disabled={loading}
            >
              {BRANCHES.map((branch) => (
                <option key={branch} value={branch}>
                  {branch}
                </option>
              ))}
            </SmartSelect>
          </div>

          <div>
            <label htmlFor="entity" className="block text-[13px] font-medium text-gray-700 mb-1.5">
              Books *
            </label>
            {isMultiEntityRole(formData.role) ? (
              <p className="h-9 flex items-center text-sm text-gray-500">All books</p>
            ) : (
              <SmartSelect
                id="entity"
                name="entity"
                required
                value={formData.entity}
                onChange={handleChange}
                className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 w-full"
                disabled={loading}
              >
                <option value="RYAN" disabled={formData.branch === 'Mumbai'}>Ryan Medihub</option>
                <option value="LADOLCE" disabled={!['Mumbai', 'All'].includes(formData.branch)}>La Dolce</option>
              </SmartSelect>
            )}
            <p className="mt-1 text-xs text-gray-500">
              Which company&apos;s finance this user sees. A change takes effect within 5 minutes — no re-login needed.
            </p>
          </div>

          <div className="flex items-center justify-end space-x-4 pt-6 border-t border-gray-200">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 transition-colors"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {loading ? 'Saving...' : isEditMode ? 'Update User' : 'Create User'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}