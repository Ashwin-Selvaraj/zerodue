import 'package:flutter_test/flutter_test.dart';
import 'package:zerodue/core/models.dart';
import 'package:zerodue/core/web_address.dart';

void main() {
  group('cleanWebAddress', () {
    test('keeps a full address and drops trailing slashes', () {
      expect(cleanWebAddress(' https://app.example.com// '),
          'https://app.example.com');
      expect(cleanWebAddress('http://192.168.1.5:3000/'),
          'http://192.168.1.5:3000');
    });

    test('adds https for names, and http for addresses only on your network',
        () {
      expect(cleanWebAddress('app.example.com'), 'https://app.example.com');
      expect(cleanWebAddress('192.168.1.5:3000'), 'http://192.168.1.5:3000');
      expect(cleanWebAddress('localhost:3000'), 'http://localhost:3000');
      expect(cleanWebAddress('mac.local:3000'), 'http://mac.local:3000');
    });

    test('refuses things that are not web addresses', () {
      for (final raw in ['', '   ', 'ftp://x.example', 'javascript:alert(1)']) {
        expect(cleanWebAddress(raw), isNull, reason: raw);
      }
    });
  });

  test('guesses the web app from the usual development API address', () {
    expect(
        guessWebAddress('http://192.168.1.5:4000'), 'http://192.168.1.5:3000');
    expect(guessWebAddress('https://api.example.com'), isNull);
    expect(guessWebAddress('not a url'), isNull);
  });

  test('sameSite compares scheme, host and port', () {
    const app = 'http://192.168.1.5:3000';
    expect(sameSite(app, 'http://192.168.1.5:3000/bills'), isTrue);
    expect(sameSite(app, 'http://192.168.1.5:4000/health'), isFalse);
    expect(sameSite(app, 'https://192.168.1.5:3000/'), isFalse);
    expect(sameSite(app, 'https://evil.example/'), isFalse);
  });

  test('a session remembers the web address, and old sessions have none', () {
    const session = Session(
        apiUrl: 'http://x:4000',
        deviceToken: 't',
        deviceId: 'd',
        salt: 's',
        webUrl: 'http://x:3000');
    expect(Session.fromJson(session.toJson()).webUrl, 'http://x:3000');
    expect(session.copyWith(allowList: ['A']).webUrl, 'http://x:3000');
    expect(session.withWebUrl(null).toJson().containsKey('webUrl'), isFalse);
    expect(
        Session.fromJson({
          'apiUrl': 'http://x:4000',
          'deviceToken': 't',
          'deviceId': 'd',
          'salt': 's',
        }).webUrl,
        isNull);
  });
}
