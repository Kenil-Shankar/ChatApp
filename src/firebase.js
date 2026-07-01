import { initializeApp } from "firebase/app";

import { getAuth } from "firebase/auth";

import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey:
    "AIzaSyC3PaZZnzR8QYXFcA3j6HFZdvxcp8qz4UI",

  authDomain:
    "chatapp-321f7.firebaseapp.com",

  projectId:
    "chatapp-321f7",

  messagingSenderId:
    "324841516973",

  appId:
    "1:324841516973:web:6b716cf6ba1693ef9e3b24"
};

const app =
  initializeApp(firebaseConfig);

export const auth =
  getAuth(app);

export const db =
  getFirestore(app);