import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/auth.api';
import {
  CertificateRecord,
  downloadCertificatePdf,
  getMyCertificate,
  listCertificates,
  MyCertificateResponse,
} from '../api/certificates.api';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';

export function CertificatePage() {
  const { user } = useAuth();
  const isIntern = user?.role === 'intern';

  const [myCert, setMyCert] = useState<MyCertificateResponse | null>(null);
  const [allCerts, setAllCerts] = useState<CertificateRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingCode, setDownloadingCode] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        if (isIntern) {
          const res = await getMyCertificate();
          if (active) setMyCert(res);
        } else {
          const res = await listCertificates();
          if (active) setAllCerts(res.certificates);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Failed to load certificates.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [isIntern]);

  const handleDownload = async (code: string) => {
    setDownloadingCode(code);
    setError(null);
    try {
      await downloadCertificatePdf(code);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to download PDF.');
    } finally {
      setDownloadingCode(null);
    }
  };

  return (
    <div className="dashboard-shell">
      <Navbar />

      <main className="dashboard-main">
        {error && (
          <div className="alert-error" role="alert">
            {error}
          </div>
        )}

        <section className="panel">
          <h1 className="panel-title" style={{ marginBottom: '0.5rem' }}>
            {isIntern ? 'My Internship Certificate' : 'Issued Certificates'}
          </h1>

          {isLoading ? (
            <div className="empty-state">Loading certificate data...</div>
          ) : isIntern && myCert ? (
            myCert.issued && myCert.certificate ? (
              <div>
                <p className="auth-subtitle">
                  Congratulations! All 8 weekly tasks have been approved.
                </p>
                <div className="profile-grid" style={{ marginBottom: '1rem' }}>
                  <div className="profile-item">
                    <div className="profile-label">Holder Name</div>
                    <div className="profile-value">{myCert.certificate.holderName}</div>
                  </div>
                  <div className="profile-item">
                    <div className="profile-label">Domain</div>
                    <div className="profile-value">{myCert.certificate.domain}</div>
                  </div>
                  <div className="profile-item">
                    <div className="profile-label">Cohort</div>
                    <div className="profile-value">{myCert.certificate.cohortName}</div>
                  </div>
                  <div className="profile-item">
                    <div className="profile-label">Verification Code</div>
                    <div className="profile-value" style={{ fontSize: '0.8rem' }}>
                      <code>{myCert.certificate.code}</code>
                    </div>
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    className="btn btn-primary-inline"
                    type="button"
                    disabled={downloadingCode === myCert.certificate.code}
                    onClick={() => void handleDownload(myCert.certificate!.code)}
                  >
                    {downloadingCode === myCert.certificate.code
                      ? 'Generating PDF...'
                      : 'Download PDF Certificate'}
                  </button>
                  <Link className="btn btn-secondary" to={`/verify/${myCert.certificate.code}`}>
                    Open Public Verification Page
                  </Link>
                </div>
              </div>
            ) : (
              <div>
                <p className="auth-subtitle">
                  Your certificate will be issued automatically once all 8 weekly tasks are
                  approved.
                </p>
                <div className="alert-notice">
                  <span>
                    <strong>Current Progress:</strong> {myCert.progress.approvedCount} /{' '}
                    {myCert.progress.requiredCount} tasks approved
                  </span>
                  <Link className="btn btn-secondary btn-sm" to="/timeline">
                    View Timeline
                  </Link>
                </div>
              </div>
            )
          ) : allCerts.length === 0 ? (
            <div className="empty-state">No certificates have been issued yet.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Holder</th>
                    <th>Domain</th>
                    <th>Cohort</th>
                    <th>Issued</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {allCerts.map((cert) => (
                    <tr key={cert.code}>
                      <td>
                        <strong>{cert.holderName}</strong>
                      </td>
                      <td>{cert.domain}</td>
                      <td>{cert.cohortName}</td>
                      <td>{new Date(cert.issuedAt).toLocaleDateString()}</td>
                      <td>
                        <div className="row-actions">
                          <Link className="btn btn-secondary btn-sm" to={`/verify/${cert.code}`}>
                            Verify
                          </Link>
                          <button
                            className="btn btn-primary-inline btn-sm"
                            type="button"
                            disabled={downloadingCode === cert.code}
                            onClick={() => void handleDownload(cert.code)}
                          >
                            {downloadingCode === cert.code ? 'Loading...' : 'Download PDF'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
