import { InjectionToken, inject } from "@angular/core";
import { getApp, getApps, initializeApp } from "firebase/app";
import type { FirebaseApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import type { Auth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { firebaseConfig } from "./config";

/**
 * Instancias de Firebase como tokens de inyección. Cada una se crea la primera vez que
 * alguien la pide (`inject(FIRESTORE)`), y en los tests se sustituyen con
 * `{ provide: FIRESTORE, useValue: … }`.
 */
export const FIREBASE_APP = new InjectionToken<FirebaseApp>("FIREBASE_APP", {
  providedIn: "root",
  factory: () => (getApps().length > 0 ? getApp() : initializeApp(firebaseConfig)),
});

export const FIREBASE_AUTH = new InjectionToken<Auth>("FIREBASE_AUTH", {
  providedIn: "root",
  factory: () => getAuth(inject(FIREBASE_APP)),
});

/** Firestore guarda en memoria, no en disco: la app funciona solo con conexión. */
export const FIRESTORE = new InjectionToken<Firestore>("FIRESTORE", {
  providedIn: "root",
  factory: () => getFirestore(inject(FIREBASE_APP)),
});
