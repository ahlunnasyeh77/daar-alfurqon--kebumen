// js/firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyAEhuCsQqUJEZkBkvqcQUzXywX8MPHffpg",
  authDomain: "daar-alfurqon-kebumen.firebaseapp.com",
  projectId: "daar-alfurqon-kebumen",
  storageBucket: "daar-alfurqon-kebumen.firebasestorage.app",
  messagingSenderId: "766558864988",
  appId:  "1:766558864988:web:f5b9d8d526520201820899",
   measurementId: "G-55LLS8VF3P"
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
