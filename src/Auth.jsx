import { useState } from "react";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword
} from "firebase/auth";

import {
  doc,
  setDoc
} from "firebase/firestore";

import { auth, db } from "./firebase";

import "./Auth.css";

function Auth() {

  const [isLogin, setIsLogin] =
    useState(true);

  const [email, setEmail] =
    useState("");

  const [password, setPassword] =
    useState("");

  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [username, setUsername] =
    useState("");

  const [loading, setLoading] =
    useState(false);

  const [errorMessage, setErrorMessage] =
    useState("");

  const handleSubmit = async (e) => {

    e.preventDefault();

    setLoading(true);
    setErrorMessage("");

    try {

      if (isLogin) {

        await signInWithEmailAndPassword(
          auth,
          email,
          password
        );

      } else {

        if (password.length < 6) {
          setErrorMessage("Password must be at least 6 characters");
          setLoading(false);
          return;
        }

        if (password !== confirmPassword) {
          setErrorMessage("Passwords do not match");
          setLoading(false);
          return;
        }

        if (username.length > 15) {

          setErrorMessage(
            "Username max 15 characters"
          );

          setLoading(false);

          return;
        }

        const userCredential =
          await createUserWithEmailAndPassword(
            auth,
            email,
            password
          );

        const user =
          userCredential.user;

        await setDoc(
          doc(db, "users", user.uid),
          {
            uid:user.uid,
            email,
            username,
            friends:[]
          }
        );

      }

    } catch (error) {

      setErrorMessage(error.message);

    }

    setLoading(false);

  };

  return (

    <div className="auth">

      <form
        className="auth-form"
        onSubmit={handleSubmit}
      >

        <h1>
          {isLogin
            ? "Welcome Back"
            : "Create Account"}
        </h1>

        {!isLogin && (

          <input
            type="text"
            placeholder="Username"
            value={username}
            maxLength={15}
            onChange={(e) =>
              setUsername(
                e.target.value
              )
            }
          />

        )}

        <input
          type="email"
          placeholder="Email Address"
          value={email}
          onChange={(e) =>
            setEmail(
              e.target.value
            )
          }
        />

        <input
          placeholder="Password"
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {!isLogin && (

          <input
            type={showPassword ? "text" : "password"}
            placeholder="Confirm Password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />

        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <input
            id="showPass"
            type="checkbox"
            checked={showPassword}
            onChange={(e) => setShowPassword(e.target.checked)}
          />
          <label htmlFor="showPass" style={{ fontSize: 13, color: '#9f9f9f', cursor: 'pointer' }}>Show password</label>
        </div>

        {errorMessage && (
          <div className="auth-error">
            {errorMessage}
          </div>
        )}

        <button type="submit">

          {loading
            ? "Please wait..."
            : isLogin
              ? "Login"
              : "Register"}

        </button>

        <p
          onClick={() =>
            setIsLogin(!isLogin)
          }
        >

          {isLogin
            ? "Create new account"
            : "Already have an account?"}

        </p>

      </form>

    </div>

  );
}

export default Auth;