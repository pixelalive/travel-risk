import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <strong className="brand footer-brand">
            <span className="brand-mark" aria-hidden="true"><span /></span>TravelRisk
          </strong>
          <p className="muted small">© 2026 TravelRisk · Built with FastAPI and React</p>
        </div>
        <nav className="footer-links" aria-label="Footer">
          <Link to="/privacy">Privacy</Link>
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
          <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">CAMS (Copernicus)</a>
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>
        </nav>
      </div>
    </footer>
  );
}
