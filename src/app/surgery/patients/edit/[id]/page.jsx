"use client";

import { useState, useEffect } from "react";
import Sidebar from "@/components/Sidebars/SurgerySidebar";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { useParams } from "next/navigation";
import InputField from "@/components/InputField";
import { findMissingDetails, surgeryRequired } from "@/lib/patientRequiredFields";
import { prepareFileForUpload, formatBytes } from "@/utils/compressImage";
import {
  isPdfUrl as isPDF,
  fileNameFromUrl as getFileName,
  normalizeFileUrl,
} from "@/utils/fileUrl";
import {
  Upload,
  X,
  FileText,
  Image,
  Calendar,
  User,
  Heart,
  Scissors,
  FileUp,
  Save,
  ArrowLeft,
  Edit3,
  Eye,
  Download,
} from "lucide-react";
import { confirmAction } from "@/components/ui/confirm";

const StepHeader = ({ title, description }) => (
  <div className="pb-4 border-b border-gray-100">
    <h3 className="text-base font-semibold text-gray-900">{title}</h3>
    {description && <p className="mt-0.5 text-sm text-gray-500">{description}</p>}
  </div>
);

const MultiSelectEmployee = ({ label, required, options, selectedIds, onChange }) => {
  const handleToggle = (employeeId) => {
    const newSelection = selectedIds.includes(employeeId)
      ? selectedIds.filter((id) => id !== employeeId)
      : [...selectedIds, employeeId];
    onChange(newSelection);
  };

  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-gray-700">{label}{required && <span className="text-rose-500 ml-0.5">*</span>}</label>
      <div className="border border-gray-300 rounded-md p-4 bg-white max-h-48 overflow-y-auto">
        {options.length === 0 ? (
          <p className="text-sm text-gray-500">No employees available</p>
        ) : (
          <div className="space-y-2">
            {options.map((employee) => (
              <label
                key={employee._id}
                className="flex items-center space-x-3 cursor-pointer hover:bg-gray-50 p-2 rounded transition-colors"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.includes(employee._id)}
                  onChange={() => handleToggle(employee._id)}
                  className="h-4 w-4 text-indigo-600 focus:ring-indigo-500/15 border-gray-200 rounded"
                />
                <span className="text-sm text-gray-700">{employee.name}</span>
              </label>
            ))}
          </div>
        )}
      </div>
      {selectedIds.length > 0 && (
        <p className="text-sm text-gray-600 mt-2">
          {selectedIds.length} selected
        </p>
      )}
    </div>
  );
};

const DocumentUpload = ({
  title,
  icon: Icon,
  color,
  files,
  onUpload,
  onRemove,
  accept,
  uploadId,
  isUploading,
}) => {
  const [viewingFile, setViewingFile] = useState(null);

  const handleViewFile = (fileUrl) => {
    setViewingFile(normalizeFileUrl(fileUrl));
  };

  const handleDownloadFile = (fileUrl) => {
    const fileName = getFileName(fileUrl);
    const link = document.createElement("a");
    link.href = normalizeFileUrl(fileUrl);
    link.download = fileName;
    link.target = "_blank";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <>
      <div className="bg-gray-50 p-6 rounded-lg border-2 border-dashed border-gray-300">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 text-gray-400 mb-4 flex items-center justify-center">
            <Icon size={48} />
          </div>
          <h4 className="text-lg font-semibold text-gray-900 mb-2">{title}</h4>
          <input
            type="file"
            multiple
            accept={accept}
            onChange={(e) => onUpload(e.target.files)}
            className="hidden"
            id={uploadId}
            disabled={isUploading}
          />
          <label
            htmlFor={uploadId}
            className={`inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white ${
              isUploading
                ? "bg-gray-400 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-700 cursor-pointer"
            } transition-colors duration-200`}
          >
            <Upload className="mr-2" size={20} />
            {isUploading ? "Uploading..." : "Add Files"}
          </label>

          {files.length > 0 && (
            <div className="mt-4">
              <h5 className="text-sm font-medium text-gray-700 mb-2">
                Uploaded Files ({files.length}):
              </h5>
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {files.map((filePath, index) => {
                  const fileName = getFileName(filePath);
                  const isPdf = isPDF(filePath);

                  return (
                    <div
                      key={index}
                      className="flex items-center justify-between bg-white px-4 py-3 rounded-md border hover:border-blue-300 transition-colors"
                    >
                      <div className="flex items-center space-x-3 flex-1 min-w-0">
                        <div
                          className={`shrink-0 w-8 h-8 rounded flex items-center justify-center ${
                            isPdf ? "bg-red-100" : "bg-blue-100"
                          }`}
                        >
                          {isPdf ? (
                            <FileText size={16} className="text-red-600" />
                          ) : (
                            <Image size={16} className="text-blue-600" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-sm font-medium text-gray-700 block truncate">
                            {fileName}
                          </span>
                          <p className="text-xs text-gray-500">
                            {isPdf ? "PDF Document" : "Image File"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center space-x-2 ml-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleViewFile(filePath)}
                          className="p-2 text-blue-600 hover:bg-blue-100 rounded transition-colors"
                          title="View file"
                        >
                          <Eye size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadFile(filePath)}
                          className="p-2 text-green-600 hover:bg-green-100 rounded transition-colors"
                          title="Download file"
                        >
                          <Download size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(index)}
                          className="p-2 text-red-600 hover:bg-red-100 rounded transition-colors"
                          title="Remove file"
                        >
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {viewingFile && (
        <div
          className="fixed inset-0 overlay-in bg-gray-950/40 flex items-center justify-center z-50 p-4"
          onClick={() => setViewingFile(null)}
        >
          <div
            className="relative bg-white rounded-lg w-full max-w-6xl h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b bg-gray-50">
              <h3 className="font-semibold text-gray-900">
                {getFileName(viewingFile)}
              </h3>
              <button
                onClick={() => setViewingFile(null)}
                className="text-gray-600 hover:text-gray-900 text-xl font-medium tracking-tight px-3 hover:bg-gray-200 rounded"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-hidden bg-gray-100">
              {isPDF(viewingFile) ? (
                <iframe
                  src={viewingFile}
                  className="w-full h-full border-0"
                  title="PDF Viewer"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-4">
                  <img
                    src={viewingFile}
                    alt="Document"
                    className="max-w-full max-h-full object-contain"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default function PatientEditDetails() {
  const [step, setStep] = useState(1);
  const [isUpdating, setIsUpdating] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [updateStatus, setUpdateStatus] = useState(null);
  const [uploadingFiles, setUploadingFiles] = useState({});
  const [employees, setEmployees] = useState({
    Agent: [],
    Counsellor: [],
    Doctor: [],
    Technician: [],
    Implanter: [],
    Others: [],
  });

  // Not edited here (the form has no counselling section): only decides if surgery details are mandatory.
  const [readyForSurgery, setReadyForSurgery] = useState(false);
  const [formData, setFormData] = useState({
    personal: {
      name: "",
      phone: "",
      email: "",
      age: "",
      gender: "",
      branch: "",
      address: "",
      profession: "",
      visitDate: "",
      reference: "",
      packageQuoted: "",
      techniqueQuoted: "",
      remarks: "",
    },
    medical: {
      allergies: "",
      medicalHistory: "",
      bloodGroup: "",
      sugar: "",
      bp: "",
      pulse: "",
      weight: "",
      hiv: "",
      hcv: "",
    },
    surgery: {
      surgeryDate: "",
      location: "",
      OT: "",
      technique: "",
      graftsneed: "",
      graftsImplanted: "",
      donorCondition: "",
      doctor: [],
      seniorTech: [],
      implanterRight: [],
      implanterLeft: [],
      graftingPerson: [],
      helper: [],
    },
    documents: {
      images: [],
      consentForm: [],
      suregeryForm: [],
      consultForm: [],
    },
    ops: {
      status: "",
      patientId: "",
      lastUpdated: "",
    },
  });

  const params = useParams();
  const id = params.id;
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    const fetchEmployees = async () => {
      try {
        const response = await fetch("/api/employees/get-id");
        const result = await response.json();
        if (result.success) {
          setEmployees(result.data);
        }
      } catch (error) {
        console.error("Error fetching employees:", error);
      }
    };
    fetchEmployees();
  }, []);

  useEffect(() => {
    if (!id) return;

    const fetchPatientData = async () => {
      try {
        const res = await fetch(`/api/admin/patient-data?id=${id}`, {
          method: "GET",
        });

        if (!res.ok) {
          router.push("/404");
          return;
        }

        const data = await res.json();
        if (data.success && data.patient) {
          const patientData = data.patient;

          const extractIds = (data) => {
            if (!data) return [];
            if (Array.isArray(data)) {
              return data
                .map((item) => (typeof item === "object" ? item._id : item))
                .filter(Boolean);
            }
            return [];
          };

          setReadyForSurgery(!!patientData.counselling?.readyForSurgery);
          setFormData({
            personal: {
              name: patientData.personal?.name || "",
              phone: patientData.personal?.phone || "",
              email: patientData.personal?.email || "",
              age: patientData.personal?.age || "",
              gender: patientData.personal?.gender || "",
              branch: patientData.personal?.branch || "",
              address: patientData.personal?.address || "",
              profession: patientData.personal?.profession || "",
              visitDate: patientData.personal?.visitDate
                ? patientData.personal.visitDate.split("T")[0]
                : "",
              reference: patientData.personal?.reference?._id || "",
              packageQuoted: patientData.personal?.packageQuoted || "",
              techniqueQuoted: patientData.personal?.techniqueQuoted || "",
              remarks: patientData.personal?.remarks || "",
            },
            medical: {
              allergies: patientData.medical?.allergies || "",
              medicalHistory: patientData.medical?.medicalHistory || "",
              bloodGroup: patientData.medical?.bloodGroup || "",
              sugar: patientData.medical?.sugar || "",
              bp: patientData.medical?.bp || "",
              pulse: patientData.medical?.pulse || "",
              weight: patientData.medical?.weight || "",
              hiv: patientData.medical?.hiv || "",
              hcv: patientData.medical?.hcv || "",
            },
            surgery: {
              surgeryDate: patientData.surgery?.surgeryDate
                ? patientData.surgery.surgeryDate.split("T")[0]
                : "",
              location: patientData.surgery?.location || "",
              OT: patientData.surgery?.OT ?? "",
              technique: patientData.surgery?.technique || "",
              graftsneed: patientData.surgery?.graftsneed ?? "",
              graftsImplanted: patientData.surgery?.graftsImplanted ?? "",
              donorCondition: patientData.surgery?.donorCondition || "",
              doctor: extractIds(patientData.surgery?.doctor),
              seniorTech: extractIds(patientData.surgery?.seniorTech),
              implanterRight: extractIds(patientData.surgery?.implanterRight),
              implanterLeft: extractIds(patientData.surgery?.implanterLeft),
              graftingPerson: extractIds(patientData.surgery?.graftingPerson),
              helper: extractIds(patientData.surgery?.helper),
            },
            documents: {
              images: patientData.documents?.images || [],
              consentForm: patientData.documents?.consentForm || [],
              suregeryForm: patientData.documents?.suregeryForm || [],
              consultForm: patientData.documents?.consultForm || [],
            },
            ops: {
              status: patientData.ops?.status || "",
              patientId: patientData._id || "",
              lastUpdated: patientData.updatedAt || "",
            },
          });
        }
      } catch (err) {
        console.error("Error fetching patient data:", err);
        router.push("/404");
      }
    };

    fetchPatientData();
  }, [id, router]);

  const stepConfig = [
    { number: 1, title: "Personal Details", icon: User, color: "blue" },
    { number: 2, title: "Medical Details", icon: Heart, color: "red" },
    { number: 3, title: "Surgery Details", icon: Scissors, color: "orange" },
    { number: 4, title: "Documents", icon: FileUp, color: "indigo" },
  ];

  const handleChange = (section, field, value) => {
    setFormData((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: value,
      },
    }));
  };

  const createChangeHandler = (section, field) => {
    return (e) => {
      const value =
        e.target.type === "checkbox" ? e.target.checked : e.target.value;
      handleChange(section, field, value);
    };
  };

  const handleFileUpload = async (section, files) => {
    if (!files || files.length === 0) return;

    setUploadingFiles((prev) => ({ ...prev, [section]: true }));

    try {
      const compressionNotes = [];
      const uploadPromises = Array.from(files).map(async (file) => {
        const { file: preparedFile, wasCompressed, originalSize, compressedSize, warning } =
          await prepareFileForUpload(file);
        if (warning) compressionNotes.push(warning);
        if (wasCompressed) {
          compressionNotes.push(`${file.name}: ${formatBytes(originalSize)} → ${formatBytes(compressedSize)}`);
        }

        const formDataToSend = new FormData();
        formDataToSend.append("file", preparedFile);
        formDataToSend.append("section", section);
        formDataToSend.append("patientId", id);

        const response = await fetch("/api/upload", {
          method: "POST",
          body: formDataToSend,
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.message || `Failed to upload ${file.name}`);
        }

        const data = await response.json();
        return data.filePath;
      });

      const uploadedPaths = await Promise.all(uploadPromises);

      setFormData((prev) => ({
        ...prev,
        documents: {
          ...prev.documents,
          [section]: [...prev.documents[section], ...uploadedPaths],
        },
      }));

      setUpdateStatus({
        type: "success",
        message: [`Successfully uploaded ${uploadedPaths.length} file(s)`, ...compressionNotes].join(" · "),
      });

      setTimeout(() => setUpdateStatus(null), 3000);
    } catch (error) {
      console.error("Error uploading files:", error);
      setUpdateStatus({
        type: "error",
        message:
          error.message || "Failed to upload some files. Please try again.",
      });
    } finally {
      setUploadingFiles((prev) => ({ ...prev, [section]: false }));
    }
  };

  const removeFile = async (section, index) => {
    const filePath = formData.documents[section][index];

    if (!await confirmAction("Are you sure you want to remove this file?")) {
      return;
    }

    try {
      const response = await fetch("/api/upload", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        // The route derives publicId + resourceType from the URL: a raw PDF
        // keeps its extension in the public_id, and legacy PDF URLs have none.
        body: JSON.stringify({ filePath }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        setFormData((prev) => ({
          ...prev,
          documents: {
            ...prev.documents,
            [section]: prev.documents[section].filter((_, i) => i !== index),
          },
        }));

        setUpdateStatus({
          type: "success",
          message: "File removed successfully",
        });

        setTimeout(() => setUpdateStatus(null), 3000);
      } else {
        throw new Error(result.message || "Failed to delete file");
      }
    } catch (error) {
      console.error("Error removing file:", error);
      setUpdateStatus({
        type: "error",
        message: error.message || "Failed to remove file. Please try again.",
      });
    }
  };

  const cleanObjectIdFields = (data) => {
    const cleaned = JSON.parse(JSON.stringify(data));

    const objectIdFields = {
      personal: ["reference"],
    };

    const arrayObjectIdFields = {
      surgery: [
        "doctor",
        "seniorTech",
        "implanterRight",
        "implanterLeft",
        "graftingPerson",
        "helper",
      ],
    };

    Object.keys(objectIdFields).forEach((section) => {
      if (cleaned[section]) {
        objectIdFields[section].forEach((field) => {
          if (
            cleaned[section][field] === "" ||
            cleaned[section][field] === undefined
          ) {
            cleaned[section][field] = null;
          }
        });
      }
    });

    Object.keys(arrayObjectIdFields).forEach((section) => {
      if (cleaned[section]) {
        arrayObjectIdFields[section].forEach((field) => {
          if (Array.isArray(cleaned[section][field])) {
            cleaned[section][field] = cleaned[section][field].filter(
              (id) => id && id !== ""
            );
            if (cleaned[section][field].length === 0) {
              cleaned[section][field] = [];
            }
          } else if (
            cleaned[section][field] === "" ||
            cleaned[section][field] === undefined
          ) {
            cleaned[section][field] = [];
          }
        });
      }
    });

    const numberFields = {
      personal: ["age", "packageQuoted"],
      surgery: ["OT", "graftsneed", "graftsImplanted"],
    };

    Object.keys(numberFields).forEach((section) => {
      if (cleaned[section]) {
        numberFields[section].forEach((field) => {
          if (
            cleaned[section][field] === "" ||
            cleaned[section][field] === undefined
          ) {
            cleaned[section][field] = null;
          }
        });
      }
    });

    return cleaned;
  };

  const needsSurgery = surgeryRequired({ ...formData, counselling: { readyForSurgery } });

  const handleUpdate = async () => {
    const missing = findMissingDetails({ ...formData, counselling: { readyForSurgery } }, ["surgery"]);
    if (missing) {
      setStep(3);
      toast.error(missing.message);
      return;
    }
    setIsUpdating(true);
    setUpdateStatus(null);

    try {
      const cleanedData = cleanObjectIdFields(formData);

      const updateData = {
        ...cleanedData,
        ops: {
          ...cleanedData.ops,
          lastUpdated: new Date().toISOString(),
        },
      };

      const response = await fetch(`/api/patients/update?id=${id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updateData),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData.message || `HTTP error! status: ${response.status}`
        );
      }

      const result = await response.json();

      if (result.success) {
        toast.success("Updated successfully!");

        setUpdateStatus({
          type: "success",
          message: "Patient details updated successfully!",
        });

        setTimeout(() => setUpdateStatus(null), 5000);
      } else {
        throw new Error(result.message || "Update failed");
      }
    } catch (error) {
      console.error("Error updating patient data:", error);
      toast.error("Update failed: " + error.message);

      setUpdateStatus({
        type: "error",
        message:
          error.message ||
          "Failed to update patient details. Please try again.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const nextStep = () => setStep(Math.min(step + 1, 4));
  const prevStep = () => setStep(Math.max(step - 1, 1));

  return (
    <section className="flex min-h-screen">
      <Sidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

      <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6">
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <div className="px-6 py-5 border-b border-gray-200">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="flex items-center space-x-4">
                <button
                  className="p-2 -ml-2 text-gray-500 hover:bg-gray-100 hover:text-gray-900 rounded-lg transition-colors"
                  aria-label="Back"
                  onClick={() => router.back()}
                >
                  <ArrowLeft size={20} />
                </button>
                <div>
                  <h1 className="text-xl font-semibold tracking-tight text-gray-900">Edit {formData.personal?.name || "patient"}</h1>
                  <p className="mt-1 text-sm text-gray-500">
                    {String(formData.ops.status || "").replace(/_/g, " ").toLowerCase().replace(/^./, (s) => s.toUpperCase()) || "No status"}
                    <span className="text-gray-400"> · ID {String(formData.ops.patientId || "").slice(-6)}</span>
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-gray-500">Last updated</p>
                <p className="text-sm font-medium text-gray-900">
                  {formData.ops.lastUpdated
                    ? new Date(formData.ops.lastUpdated).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
                    : "Not available"}
                </p>
              </div>
            </div>
          </div>

          {updateStatus && (
            <div
              className={`px-8 py-4 ${
                updateStatus.type === "success"
                  ? "bg-green-50 text-green-800 border border-green-200 rounded-lg"
                  : "bg-red-50 text-red-800 border border-red-200 rounded-lg"
              }`}
            >
              <div className="flex">
                <div className="shrink-0">
                  
                </div>
                <div className="ml-3">
                  <p className="text-sm font-medium">{updateStatus.message}</p>
                </div>
              </div>
            </div>
          )}

          <div className="px-4 py-4 sm:px-8 sm:py-5 border-b border-gray-200">
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between sm:items-center">
              <ol aria-label="Form steps" className="flex flex-wrap items-center gap-x-1 gap-y-2">
                {stepConfig.map((stepInfo, i) => {
                  const state = stepInfo.number === step ? "current" : stepInfo.number < step ? "done" : "todo";
                  return (
                    <li key={stepInfo.number} className="flex items-center gap-1 shrink-0">
                      {i > 0 && <span aria-hidden className={`w-4 xl:w-8 h-px transition-colors duration-200 ${stepInfo.number <= step ? "bg-indigo-600" : "bg-gray-200"}`} />}
                      <button
                        type="button"
                        onClick={() => setStep(stepInfo.number)}
                        aria-current={state === "current" ? "step" : undefined}
                        className={`group flex items-center gap-2 h-8 pl-1 pr-2.5 rounded-full text-[13px] transition-colors duration-150 ${state === "current" ? "bg-indigo-50 text-indigo-700 font-medium" : state === "done" ? "text-gray-700 hover:bg-gray-50" : "text-gray-500 hover:bg-gray-50 hover:text-gray-800"}`}
                      >
                        <span className={`grid place-items-center w-6 h-6 rounded-full text-xs font-semibold tabular-nums transition-colors duration-200 ${state === "todo" ? "bg-white border border-gray-300 text-gray-500" : "bg-indigo-600 text-white"}`}>
                          {state === "done" ? <svg aria-hidden viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg> : stepInfo.number}
                        </span>
                        <span className="whitespace-nowrap">{stepInfo.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>

          <div className="px-4 py-6 sm:px-8 sm:py-8">
            {step === 1 && (
              <div className="space-y-8">
                <StepHeader
                  icon={User}
                  title="Personal Information"
                  description="Update basic personal details"
                  color="blue"
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 gap-x-12">
                  <InputField
                    label="Full Name"
                    required
                    value={formData.personal.name}
                    onChange={createChangeHandler("personal", "name")}
                    placeholder="Enter full name"
                  />

                  <InputField
                    label="Phone Number"
                    type="tel"
                    required
                    value={formData.personal.phone}
                    onChange={createChangeHandler("personal", "phone")}
                    placeholder="Enter phone number"
                  />

                  <InputField
                    label="Email Address"
                    type="email"
                    value={formData.personal.email}
                    onChange={createChangeHandler("personal", "email")}
                    placeholder="Enter email address"
                  />

                  <InputField
                    label="Age"
                    type="number"
                    value={formData.personal.age}
                    onChange={createChangeHandler("personal", "age")}
                    placeholder="Enter age"
                  />

                  <InputField
                    label="Gender"
                    type="select"
                    value={formData.personal.gender}
                    onChange={createChangeHandler("personal", "gender")}
                    options={[
                      { value: "MALE", label: "Male" },
                      { value: "FEMALE", label: "Female" },
                      { value: "OTHERS", label: "Others" },
                    ]}
                  />

                  <InputField
                    label="Branch"
                    type="select"
                    value={formData.personal.branch}
                    onChange={createChangeHandler("personal", "branch")}
                    options={[
                      { value: "Delhi", label: "Delhi" },
                      { value: "Mumbai", label: "Mumbai" },
                      { value: "Hyderabad", label: "Hyderabad" },
                      { value: "Noida", label: "Noida" },
                      { value: "Gurgaon", label: "Gurgaon" },
                    ]}
                  />

                  <InputField
                    label="Profession"
                    type="text"
                    value={formData.personal.profession}
                    onChange={createChangeHandler("personal", "profession")}
                    placeholder="Enter profession"
                  />

                  <InputField
                    label="Visit Date"
                    type="date"
                    value={formData.personal.visitDate}
                    onChange={createChangeHandler("personal", "visitDate")}
                  />

                  <InputField
                    label="Reference Source (Agent)"
                    type="searchable-select"
                    value={formData.personal.reference}
                    onChange={createChangeHandler("personal", "reference")}
                    options={employees.Agent.map((emp) => ({
                      value: emp._id,
                      label: emp.name,
                    }))}
                  />

                  <InputField
                    label="Package Quoted (₹)"
                    type="number"
                    value={formData.personal.packageQuoted}
                    onChange={createChangeHandler("personal", "packageQuoted")}
                    placeholder="Package amount"
                  />

                  <InputField
                    label="Technique Quoted"
                    type="select"
                    value={formData.personal.techniqueQuoted}
                    onChange={createChangeHandler(
                      "personal",
                      "techniqueQuoted"
                    )}
                    options={[
                      { value: "FUE", label: "FUE" },
                      { value: "INDIAN DHI", label: "Indian DHI" },
                      { value: "TURKISH DHI", label: "Turkish DHI" },
                      { value: "HYBRID", label: "HYBRID" },
                      { value: "PRP", label: "PRP" },
                      { value: "GFC", label: "GFC" },
                      { value: "Mesotherapy", label: "Mesotherapy" },
                      { value: "Alopecia", label: "Alopecia" },
                      { value: "Other", label: "Other" },
                    ]}
                  />

                  <InputField
                    label="Address"
                    type="textarea"
                    value={formData.personal.address}
                    onChange={createChangeHandler("personal", "address")}
                    placeholder="Complete address"
                    className="md:col-span-2"
                  />

                  <InputField
                    label="Remarks"
                    type="textarea"
                    value={formData.personal.remarks}
                    onChange={createChangeHandler("personal", "remarks")}
                    placeholder="Additional remarks"
                    className="md:col-span-2"
                  />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-8">
                <StepHeader
                  icon={Heart}
                  title="Medical Information"
                  description="Health history and vital signs"
                  color="red"
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 gap-x-12">
                  <InputField
                    label="Allergies"
                    type="textarea"
                    value={formData.medical.allergies}
                    onChange={createChangeHandler("medical", "allergies")}
                    placeholder="List any known allergies"
                    className="md:col-span-2"
                  />

                  <InputField
                    label="Medical History"
                    type="select"
                    value={formData.medical.medicalHistory}
                    onChange={createChangeHandler("medical", "medicalHistory")}
                    options={[
                      { value: "YES", label: "Yes" },
                      { value: "NO", label: "No" },
                      { value: "UNKNOWN", label: "Unknown" },
                    ]}
                  />

                  <InputField
                    label="Blood Group"
                    type="select"
                    value={formData.medical.bloodGroup}
                    onChange={createChangeHandler("medical", "bloodGroup")}
                    options={[
                      { value: "A+", label: "A+" },
                      { value: "A-", label: "A-" },
                      { value: "B+", label: "B+" },
                      { value: "B-", label: "B-" },
                      { value: "AB+", label: "AB+" },
                      { value: "AB-", label: "AB-" },
                      { value: "O+", label: "O+" },
                      { value: "O-", label: "O-" },
                    ]}
                  />

                  <InputField
                    label="Sugar Level"
                    type="text"
                    value={formData.medical.sugar}
                    onChange={createChangeHandler("medical", "sugar")}
                    placeholder="Sugar level"
                  />

                  <InputField
                    label="Blood Pressure"
                    type="text"
                    value={formData.medical.bp}
                    onChange={createChangeHandler("medical", "bp")}
                    placeholder="Blood pressure reading"
                  />

                  <InputField
                    label="Pulse Rate"
                    type="text"
                    value={formData.medical.pulse}
                    onChange={createChangeHandler("medical", "pulse")}
                    placeholder="Pulse rate"
                  />

                  <InputField
                    label="Weight"
                    type="text"
                    value={formData.medical.weight}
                    onChange={createChangeHandler("medical", "weight")}
                    placeholder="Weight"
                  />

                  <InputField
                    label="HIV Status"
                    type="text"
                    value={formData.medical.hiv}
                    onChange={createChangeHandler("medical", "hiv")}
                    placeholder="HIV status"
                  />

                  <InputField
                    label="HCV Status"
                    type="text"
                    value={formData.medical.hcv}
                    onChange={createChangeHandler("medical", "hcv")}
                    placeholder="HCV status"
                  />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-8">
                <StepHeader
                  icon={Scissors}
                  title="Surgery Details"
                  description="Update surgical procedure information"
                  color="orange"
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 gap-x-12">
                  <InputField
                    label="Surgery Date" required={needsSurgery}
                    type="date"
                    value={formData.surgery.surgeryDate}
                    onChange={createChangeHandler("surgery", "surgeryDate")}
                  />

                  <InputField
                    label="Surgery Location" required={needsSurgery}
                    type="text"
                    value={formData.surgery.location}
                    onChange={createChangeHandler("surgery", "location")}
                    placeholder="Surgery location"
                  />

                  <InputField
                    label="Operation Theatre (OT) Number" required={needsSurgery}
                    type="number"
                    value={formData.surgery.OT}
                    onChange={createChangeHandler("surgery", "OT")}
                    placeholder="OT number"
                  />

                  <InputField
                    label="Technique Used" required={needsSurgery}
                    type="text"
                    value={formData.surgery.technique}
                    onChange={createChangeHandler("surgery", "technique")}
                    placeholder="Surgical technique"
                  />

                  <InputField
                    label="Grafts Needed" required={needsSurgery}
                    type="number"
                    value={formData.surgery.graftsneed}
                    onChange={createChangeHandler("surgery", "graftsneed")}
                    placeholder="Number of grafts needed"
                  />

                  <InputField
                    label="Grafts Implanted" required={needsSurgery}
                    type="number"
                    value={formData.surgery.graftsImplanted}
                    onChange={createChangeHandler("surgery", "graftsImplanted")}
                    placeholder="Number of grafts implanted"
                  />

                  <InputField
                    label="Donor Area Condition" required={needsSurgery}
                    type="text"
                    value={formData.surgery.donorCondition}
                    onChange={createChangeHandler("surgery", "donorCondition")}
                    placeholder="Donor area condition"
                    className="md:col-span-2"
                  />

                  <div className="md:col-span-2">
                    <MultiSelectEmployee
                      label="Operating Doctors (Select Multiple)" required={needsSurgery}
                      options={employees.Doctor}
                      selectedIds={formData.surgery.doctor}
                      onChange={(newSelection) =>
                        handleChange("surgery", "doctor", newSelection)
                      }
                    />
                  </div>

                  <div className="md:col-span-2">
                    <MultiSelectEmployee
                      label="Senior Technicians (Select Multiple)" required={needsSurgery}
                      options={employees.Technician}
                      selectedIds={formData.surgery.seniorTech}
                      onChange={(newSelection) =>
                        handleChange("surgery", "seniorTech", newSelection)
                      }
                    />
                  </div>

                  <div className="md:col-span-2">
                    <MultiSelectEmployee
                      label="Right Side Implanters (Select Multiple)" required={needsSurgery}
                      options={employees.Implanter}
                      selectedIds={formData.surgery.implanterRight}
                      onChange={(newSelection) =>
                        handleChange("surgery", "implanterRight", newSelection)
                      }
                    />
                  </div>

                  <div className="md:col-span-2">
                    <MultiSelectEmployee
                      label="Left Side Implanters (Select Multiple)" required={needsSurgery}
                      options={employees.Implanter}
                      selectedIds={formData.surgery.implanterLeft}
                      onChange={(newSelection) =>
                        handleChange("surgery", "implanterLeft", newSelection)
                      }
                    />
                  </div>

                  <div className="md:col-span-2">
                    <MultiSelectEmployee
                      label="Grafting Specialists (Select Multiple)" required={needsSurgery}
                      options={employees.Others}
                      selectedIds={formData.surgery.graftingPerson}
                      onChange={(newSelection) =>
                        handleChange("surgery", "graftingPerson", newSelection)
                      }
                    />
                  </div>

                  <div className="md:col-span-2">
                    <MultiSelectEmployee
                      label="Surgery Helpers (Select Multiple)" required={needsSurgery}
                      options={employees.Others}
                      selectedIds={formData.surgery.helper}
                      onChange={(newSelection) =>
                        handleChange("surgery", "helper", newSelection)
                      }
                    />
                  </div>
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-8">
                <StepHeader
                  icon={FileUp}
                  title="Document Management"
                  description="Manage patient images and forms"
                  color="indigo"
                />

                <div className="space-y-8">
                  <DocumentUpload
                    title="Patient Images"
                    icon={Image}
                    color="indigo"
                    files={formData.documents.images}
                    onUpload={(files) => handleFileUpload("images", files)}
                    onRemove={(index) => removeFile("images", index)}
                    accept="image/*"
                    uploadId="images-upload"
                    isUploading={uploadingFiles.images}
                  />

                  <DocumentUpload
                    title="Consent Forms"
                    icon={FileText}
                    color="blue"
                    files={formData.documents.consentForm}
                    onUpload={(files) => handleFileUpload("consentForm", files)}
                    onRemove={(index) => removeFile("consentForm", index)}
                    accept=".pdf,.doc,.docx"
                    uploadId="consent-upload"
                    isUploading={uploadingFiles.consentForm}
                  />

                  <DocumentUpload
                    title="Surgery Forms"
                    icon={FileText}
                    color="green"
                    files={formData.documents.suregeryForm}
                    onUpload={(files) =>
                      handleFileUpload("suregeryForm", files)
                    }
                    onRemove={(index) => removeFile("suregeryForm", index)}
                    accept=".pdf,.doc,.docx"
                    uploadId="surgery-upload"
                    isUploading={uploadingFiles.suregeryForm}
                  />

                  <DocumentUpload
                    title="Consultation Forms"
                    icon={Calendar}
                    color="purple"
                    files={formData.documents.consultForm}
                    onUpload={(files) => handleFileUpload("consultForm", files)}
                    onRemove={(index) => removeFile("consultForm", index)}
                    accept=".pdf,.doc,.docx"
                    uploadId="consult-upload"
                    isUploading={uploadingFiles.consultForm}
                  />
                </div>
              </div>
            )}

            <div className="mt-12 flex justify-between items-center pt-6 border-t border-gray-200">
              {step > 1 ? (
                <button
                  type="button"
                  className="inline-flex items-center px-6 py-2 border border-gray-200 shadow-xs text-base font-medium rounded-md text-gray-700 bg-white hover:bg-gray-50 transition-colors duration-200"
                  onClick={prevStep}
                >
                  ← Previous
                </button>
              ) : (
                <div></div>
              )}

              <div className="flex space-x-4">
                {step < 4 && (
                  <button
                    type="button"
                    className="inline-flex items-center px-6 py-2 border border-transparent text-base font-medium rounded-md shadow-xs text-white bg-indigo-600 hover:bg-indigo-700 transition-colors duration-200"
                    onClick={nextStep}
                  >
                    Next →
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleUpdate}
                  className="inline-flex items-center px-8 py-2 border border-transparent text-base font-medium rounded-md shadow-xs text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors duration-200"
                  disabled={isUpdating}
                >
                  {isUpdating ? (
                    <>
                      <div className="animate-spin mr-2 h-5 w-5 border-2 border-white border-t-transparent rounded-full"></div>
                      Updating...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2" size={20} />
                      Update Details
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    </section>
  );
}