// Simple content pages: privacy and "page not found".
import { Link } from "react-router-dom";
import { Scene } from "../components/ui";

export function Privacy() {
  return (
    <div className="page page-narrow prose">
      <h1>Privacy</h1>
      <p className="muted">Last updated: December 2026. TravelRisk is a university project.</p>

      <h2>What we store</h2>
      <ul>
        <li><strong>Account:</strong> your name, email address, and a bcrypt hash of your password (never the password itself).</li>
        <li><strong>Email codes:</strong> stored only as a keyed hash and they expire after 10 minutes.</li>
        <li><strong>Saved routes:</strong> the start and end points, travel mode and distance of routes you choose to save.</li>
        <li><strong>Hazard reports:</strong> the type, optional note and location. Other people see the report, never who sent it. Reports delete themselves after 2 to 72 hours.</li>
      </ul>

      <h2>Your location</h2>
      <p>
        "My location" asks your browser for permission. The position is used only to place the A pin and to
        search for routes; it is not saved unless you save a route.
      </p>

      <h2>Services we use</h2>
      <ul>
        <li>
          Weather and air quality from <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a> and{" "}
          <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noreferrer">CAMS (Copernicus)</a>. Our server sends them map coordinates only.
        </li>
        <li>
          Map tiles and road data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>.
          Your browser loads tiles directly from their servers.
        </li>
        <li>Verification emails are sent through Gmail.</li>
      </ul>

      <h2>Your login</h2>
      <p>
        After you log in, a signed token is kept in your browser's local storage. "Log out" ends it on every
        device. We do not use tracking or advertising cookies.
      </p>

      <h2>Deleting your data</h2>
      <p>You can delete saved routes and your hazard reports at any time from their pages.</p>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="notfound">
      <Scene variant="auth" className="notfound-scene" />
      <div className="notfound-text">
        <p className="notfound-code">404</p>
        <h1>This road doesn't exist</h1>
        <p className="muted">The page you are looking for was moved, deleted, or never existed.</p>
        <div className="hero-actions">
          <Link className="btn btn-primary" to="/">Go home</Link>
          <Link className="btn btn-outline" to="/dashboard">Plan a trip</Link>
        </div>
      </div>
    </div>
  );
}
