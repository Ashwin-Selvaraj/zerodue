import 'package:flutter_test/flutter_test.dart';
import 'package:zerodue/platform/notifications.dart';

void main() {
  test('warnings are silent between 10 at night and 8 in the morning', () {
    bool quiet(int hour, [int minute = 0]) =>
        NotificationService.inQuietHours(DateTime(2027, 1, 10, hour, minute));
    expect(quiet(21, 59), isFalse);
    expect(quiet(22), isTrue);
    expect(quiet(23, 30), isTrue);
    expect(quiet(0), isTrue);
    expect(quiet(7, 59), isTrue);
    expect(quiet(8), isFalse);
    expect(quiet(13), isFalse);
  });
}
