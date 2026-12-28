import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { verifyCertificate, VerifyCertificateResponse } from '../api/certificates.api';

export function VerifyCertificatePage() {
  const { code: paramCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();

  const [codeInput, setCodeInput] = useState(paramCode ?? '');
  const [result, setResult] = useState<VerifyCertificateResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const runVerification = useCallback(async (targetCode: string) => {
    const trimmed = targetCode.trim();
    if (!trimmed) return;
    setIsLoading(true);
    try {
      const res = await verifyCertificate(trimmed);
      setResult(res);
    } catch {
      setResult({ valid: false, message: 'Certificate not found' });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (paramCode) {
      setCodeInput(paramCode);
      void runVerification(paramCode);
    }
  }, [paramCode, runVerification]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = codeInput.trim();
    if (!trimmed) return;
    navigate(`/verify/${encodeURIComponent(trimmed)}`);
  };

  return (
    <div className="auth-shell">
      <div className="auth-card" style={{ maxWidth: '560px' }}>
        <div className="brand-pill">Zalvantic Certificate Verification</div>
        <h1 className="auth-title">Verify a Certificate</h1>
        <p className="auth-subtitle">
          Enter a Zalvantic certificate verification code or scan its QR code to confirm
          authenticity.
        </p>

        <form onSubmit={handleSubmit} className="row-actions" style={{ marginBottom: '1.25rem' }}>
          <input
            className="form-input"
            type="text"
            aria-label="Certificate verification code"
            placeholder="Paste 48-character verification code..."
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
          />
          <button className="btn btn-primary-inline" type="submit" disabled={isLoading}>
            {isLoading ? 'Checking...' : 'Verify'}
          </button>
        </form>

        {isLoading ? (
          <div className="empty-state">Verifying certificate...</div>
        ) : result ? (
          result.valid ? (
            <div className="profile-item" style={{ background: '#ecfdf5', borderColor: '#a7f3d0' }}>
              <div style={{ marginBottom: '0.75rem' }}>
                <span className="status-badge status-active">Verified Authentic</span>
              </div>
              <div className="profile-grid">
                <div>
                  <div className="profile-label">Holder Name</div>
                  <div className="profile-value">{result.certificate.holderName}</div>
                </div>
                <div>
                  <div className="profile-label">Domain</div>
                  <div className="profile-value">{result.certificate.domain}</div>
                </div>
                <div>
                  <div className="profile-label">Cohort</div>
                  <div className="profile-value">{result.certificate.cohortName}</div>
                </div>
                <div>
                  <div className="profile-label">Issued Date</div>
                  <div className="profile-value">
                    {new Date(result.certificate.issuedAt).toLocaleDateString()}
                  </div>
                </div>
              </div>
              <div style={{ marginTop: '0.75rem' }}>
                <div className="profile-label">Verification Code</div>
                <div className="profile-value" style={{ fontSize: '0.8rem' }}>
                  <code>{result.certificate.code}</code>
                </div>
              </div>
            </div>
          ) : (
            <div className="alert-error" role="alert">
              <strong>Certificate not found</strong> — No valid Zalvantic certificate matches this
              verification code.
            </div>
          )
        ) : null}

        <div className="auth-footer">
          <Link to="/login">Sign in to Zalvantic Ops Portal</Link>
        </div>
      </div>
    </div>
  );
}
