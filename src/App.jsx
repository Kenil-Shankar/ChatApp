import { useEffect, useState } from "react";

import { onAuthStateChanged } from "firebase/auth";

import { auth } from "./firebase";

import Auth from "./Auth";
import Chat from "./Chat";

import "./App.css";

function App() {

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingMessage, setLoadingMessage] = useState("Initializing safe connection...");

  useEffect(() => {
    if (!loading) return;
    const messages = [
      "Connecting to secure channels...",
      "Syncing private database...",
      "Configuring encryption layer...",
      "Finalizing workspace setup..."
    ];
    let i = 0;
    const interval = setInterval(() => {
      i = (i + 1) % messages.length;
      setLoadingMessage(messages[i]);
    }, 1800);
    return () => clearInterval(interval);
  }, [loading]);

  useEffect(() => {

    const unsubscribe =
      onAuthStateChanged(
        auth,
        (currentUser) => {

          setUser(currentUser);

          setLoading(false);
        }
      );

    return () => unsubscribe();

  }, []);

  if (loading) {

    return (
      <div className="loading-container">
        <div className="loading-bg-glow"></div>
        <div className="loading-card">
          <div className="loader-visual-wrapper">
            <div className="loader-outer-ring"></div>
            <div className="loader-inner-ring"></div>
            <div className="loader-logo-badge">
              <svg viewBox="0 0 24 24">
                <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z"/>
              </svg>
            </div>
          </div>
          <h2 className="loader-title">
            NovaChat<span className="loader-dots"><span>.</span><span>.</span><span>.</span></span>
          </h2>
          <div className="loader-subtitle">
            {loadingMessage}
          </div>
        </div>
      </div>
    );

  }

  return (
    <>
      {user
        ? <Chat user={user} />
        : <Auth />}
    </>
  );
}

export default App;