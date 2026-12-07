import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyA4mcWedwiPsfs09t9zjqWYHiC4RifQobI",
  authDomain: "finstart-96143.firebaseapp.com",
  projectId: "finstart-96143",
  storageBucket: "finstart-96143.firebasestorage.app",
  messagingSenderId: "152037889838",
  appId: "1:152037889838:web:7a997f68d7a116cdbaccbf",
  measurementId: "G-2QG0LP6JCD"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);