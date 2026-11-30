
import React from 'react';
import { X } from 'lucide-react';



const MedicineManager = ({ medicines, onChange, onAdd, onRemove }) => (
  <div className="md:col-span-2">
    <label className="block text-sm font-semibold text-gray-700 mb-3">
      Medicines
    </label>
    {medicines.map((medicine, index) => (
      <div key={index} className="flex items-center space-x-3 mb-3">
        <input
          type="text"
          className="h-9 px-3 text-sm text-gray-900 bg-white border border-gray-200 rounded-lg shadow-xs placeholder:text-gray-400 hover:border-gray-300 focus:outline-none focus:ring-3 focus:ring-indigo-500/15 focus:border-indigo-500 transition-[border-color,box-shadow] duration-150 disabled:bg-gray-50 disabled:text-gray-500 flex-1"
          value={medicine}
          onChange={(e) => onChange(e.target.value, index)}
          placeholder="Medicine name"
        />
        <button aria-label="Close"
          type="button"
          className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors duration-200"
          onClick={() => onRemove(index)}
        >
          <X size={16} />
        </button>
      </div>
    ))}
    <button
      type="button"
      className="px-6 py-2 bg-green-100 text-green-700 rounded-lg hover:bg-green-200 transition-colors duration-200 font-medium"
      onClick={onAdd}
    >
      + Add Medicine
    </button>
  </div>
);


export default MedicineManager;