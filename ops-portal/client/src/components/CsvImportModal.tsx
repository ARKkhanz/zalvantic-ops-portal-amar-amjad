import { ChangeEvent, FormEvent, useState } from 'react';
import { ApiError } from '../api/auth.api';
import { CsvImportReport, importInternsCsv } from '../api/interns.api';

interface CsvImportModalProps {
  onClose: () => void;
  onImported: () => Promise<void> | void;
}

const SAMPLE_CSV = [
  'name,email,domain,cohort,status',
  'Alex Rivera,alex.rivera@example.com,MERN / MEAN Stack,Cohort 2026-Q1,active',
  'Priya Nair,priya.nair@example.com,AI / ML,Cohort 2026-Q1,active',
].join('\n');

export function CsvImportModal({ onClose, onImported }: CsvImportModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<CsvImportReport | null>(null);

  const handleDownloadTemplate = () => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'interns-import-template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setError(null);
    setReport(null);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!selectedFile) {
      setError('Please select a .csv file to upload.');
      return;
    }

    setIsUploading(true);
    try {
      const result = await importInternsCsv(selectedFile);
      setReport(result);
      if (result.summary.importedCount > 0) {
        await onImported();
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Failed to upload CSV file.');
      }
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Bulk CSV Intern Import"
    >
      <div className="modal-card" style={{ maxWidth: '640px' }}>
        <div className="panel-header" style={{ marginBottom: '0.75rem' }}>
          <h2 className="panel-title">Bulk Import Interns (CSV)</h2>
          <button className="btn btn-secondary btn-sm" type="button" onClick={handleDownloadTemplate}>
            Download Sample CSV
          </button>
        </div>

        <p className="auth-subtitle" style={{ marginBottom: '1rem' }}>
          Required columns: <code>name,email,domain,cohort,status</code>. Valid rows are imported
          even if some rows fail validation.
        </p>

        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="csv-file-input">
              Select CSV File
            </label>
            <input
              id="csv-file-input"
              className="form-input"
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
            />
          </div>

          <div className="modal-actions" style={{ marginTop: '0.75rem' }}>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={onClose}
              disabled={isUploading}
            >
              Close
            </button>
            <button className="btn btn-primary-inline" type="submit" disabled={isUploading}>
              {isUploading ? 'Importing...' : 'Upload & Import'}
            </button>
          </div>
        </form>

        {report && (
          <div style={{ marginTop: '1.25rem' }}>
            <div className="alert-notice" style={{ marginBottom: '0.9rem' }}>
              <span>
                <strong>Import Summary:</strong> Imported {report.summary.importedCount} /{' '}
                {report.summary.totalRows} rows ({report.summary.failedCount} failed)
              </span>
            </div>

            {report.errors.length > 0 && (
              <div className="table-wrap" style={{ maxHeight: '220px', overflowY: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Row #</th>
                      <th>Email</th>
                      <th>Error Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.errors.map((errItem, idx) => (
                      <tr key={`${errItem.row}-${idx}`}>
                        <td>{errItem.row}</td>
                        <td>{errItem.email}</td>
                        <td style={{ color: 'var(--danger-text)' }}>{errItem.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
