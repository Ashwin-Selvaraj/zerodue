import 'dart:convert';

import 'web_address.dart';

/// What the web app's pairing QR carries: where the server is, and the one-time code.
class PairingQr {
  const PairingQr(this.apiUrl, this.code, {this.webUrl});
  final String apiUrl;
  final String code;

  /// Where the web app is, when the QR code says. Older codes do not.
  final String? webUrl;
}

/// Reads the text of a scanned QR code, or returns null if it is not a ZeroDue pairing code
/// (so a stray QR code in view is ignored rather than trusted).
PairingQr? parsePairingQr(String raw) {
  final Object? decoded;
  try {
    decoded = jsonDecode(raw);
  } on FormatException {
    return null;
  }
  if (decoded is! Map) return null;
  final apiUrl = decoded['apiUrl'];
  final code = decoded['code'];
  if (apiUrl is! String || code is! String) return null;
  final uri = Uri.tryParse(apiUrl.trim());
  if (uri == null ||
      !(uri.scheme == 'http' || uri.scheme == 'https') ||
      uri.host.isEmpty) {
    return null;
  }
  final cleanCode = code.trim();
  if (!RegExp(r'^[A-Za-z0-9]{4,16}$').hasMatch(cleanCode)) return null;
  final web = decoded['webUrl'];
  return PairingQr(apiUrl.trim(), cleanCode,
      webUrl: web is String ? cleanWebAddress(web) : null);
}
