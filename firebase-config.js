// Firebase Web App configuration for Hourglass Journal.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCINqy-AsooO1jsHw7BsQ8tVEQG9KRUL2Y",
  authDomain: "hourglass-journal.firebaseapp.com",
  projectId: "hourglass-journal",
  storageBucket: "hourglass-journal.firebasestorage.app",
  messagingSenderId: "69349596647",
  appId: "1:69349596647:web:995294ff39ceb892fa7142"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
