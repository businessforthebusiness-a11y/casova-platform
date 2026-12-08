import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

import '../network/backend_api_client.dart';

const casovaFirebaseApiKey = String.fromEnvironment('FIREBASE_WEB_API_KEY');
const casovaFirebaseAppId = String.fromEnvironment(
  'FIREBASE_WEB_APP_ID',
  defaultValue: '1:634945779612:web:ff6727f38c7efb4a5a7a59',
);
const casovaFirebaseAndroidAppId = String.fromEnvironment(
  'FIREBASE_ANDROID_APP_ID',
  defaultValue: '1:634945779612:android:fc97c91105b2547c5a7a59',
);
const casovaFirebaseSenderId = String.fromEnvironment(
  'FIREBASE_MESSAGING_SENDER_ID',
  defaultValue: '634945779612',
);
const casovaFirebaseProjectId = String.fromEnvironment(
  'FIREBASE_PROJECT_ID',
  defaultValue: 'casova-app',
);
const casovaFirebaseAuthDomain = String.fromEnvironment(
  'FIREBASE_AUTH_DOMAIN',
  defaultValue: 'casova-app.firebaseapp.com',
);

class AuthSessionResult {
  const AuthSessionResult({
    required this.idToken,
    this.refreshToken,
    this.email,
    this.displayName,
  });

  final String idToken;
  final String? refreshToken;
  final String? email;
  final String? displayName;
}

class CasovaAuthService {
  CasovaAuthService(this._api);

  final BackendApiClient _api;
  bool _firebaseInitialized = false;

  bool get isConfigured => casovaFirebaseApiKey.isNotEmpty;

  Future<bool> _ensureFirebaseReady() async {
    if (!isConfigured) return false;
    if (_firebaseInitialized || Firebase.apps.isNotEmpty) {
      _firebaseInitialized = true;
      return true;
    }
    try {
      await Firebase.initializeApp(
        options: FirebaseOptions(
          apiKey: casovaFirebaseApiKey,
          appId: kIsWeb ? casovaFirebaseAppId : casovaFirebaseAndroidAppId,
          messagingSenderId: casovaFirebaseSenderId,
          projectId: casovaFirebaseProjectId,
          authDomain: casovaFirebaseAuthDomain,
          storageBucket: '$casovaFirebaseProjectId.firebasestorage.app',
        ),
      );
      _firebaseInitialized = true;
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<AuthSessionResult?> signInWithGoogle() async {
    final ready = await _ensureFirebaseReady();
    if (!ready) return null;

    final auth = FirebaseAuth.instance;
    final provider = GoogleAuthProvider()
      ..addScope('email')
      ..addScope('profile')
      ..setCustomParameters({'prompt': 'select_account'});

    final UserCredential cred = kIsWeb
        ? await auth.signInWithPopup(provider)
        : await auth.signInWithProvider(provider);
    final user = cred.user;
    if (user == null) return null;
    final idToken = await user.getIdToken();
    if (idToken == null || idToken.isEmpty) return null;

    return AuthSessionResult(
      idToken: idToken,
      refreshToken: user.refreshToken,
      email: user.email,
      displayName: user.displayName,
    );
  }

  Future<String?> refreshActiveIdToken(String? savedRefreshToken) async {
    if (await _ensureFirebaseReady()) {
      final current = FirebaseAuth.instance.currentUser;
      if (current != null) {
        final token = await current.getIdToken(true);
        if (token != null && token.isNotEmpty) return token;
      }
    }
    if (savedRefreshToken != null &&
        savedRefreshToken.isNotEmpty &&
        casovaFirebaseApiKey.isNotEmpty) {
      final res = await _api.firebaseRefreshToken(
        webApiKey: casovaFirebaseApiKey,
        refreshToken: savedRefreshToken,
      );
      final refreshed = res.body['id_token'] as String?;
      if (res.isSuccess && refreshed != null && refreshed.isNotEmpty) {
        return refreshed;
      }
    }
    return null;
  }

  Future<void> signOut() async {
    try {
      if (Firebase.apps.isNotEmpty) {
        await FirebaseAuth.instance.signOut();
      }
    } catch (_) {}
  }
}
