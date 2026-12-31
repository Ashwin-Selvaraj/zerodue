import 'dart:convert';

import 'models.dart';

/// Android shows at most three buttons on a notification.
const maxActions = 3;

/// What to show for a captured payment: the words and the category buttons.
class NotificationPlan {
  const NotificationPlan({
    required this.id,
    required this.title,
    required this.body,
    required this.actions,
    required this.payload,
    required this.quiet,
    this.warning = false,
  });

  final int id;
  final String title;
  final String body;

  /// Button id (`cat:<categoryId>`) to label.
  final Map<String, String> actions;

  /// Handed back when a button or the notification is tapped.
  final String payload;

  /// Informational only: no sound, nothing to do.
  final bool quiet;

  /// A spending warning, shown on its own channel rather than with the payment's category buttons.
  final bool warning;
}

/// What a tapped warning notification carries, so the app opens the savings screen.
const warningPayload = '{"w":1}';

bool isWarningPayload(String? payload) {
  try {
    return (jsonDecode(payload ?? '') as Map)['w'] == 1;
  } on Object {
    return false;
  }
}

/// The separate warning for a payment that used up part of the monthly spending room, or null.
NotificationPlan? planWarning(IngestResult result) {
  final warning = result.warning;
  if (warning == null || result.deduped) return null;
  return NotificationPlan(
    id: warning.id.hashCode & 0x7fffffff,
    title: warning.title,
    body: warning.body,
    actions: const {},
    payload: warningPayload,
    quiet: false,
    warning: true,
  );
}

/// A positive 31-bit id for a transaction, so showing it twice replaces rather than stacks.
int notificationId(String transactionId) => transactionId.hashCode & 0x7fffffff;

const _actionPrefix = 'cat:';

String actionFor(String categoryId) => '$_actionPrefix$categoryId';

/// The category id behind a button, or null when it is not a category button.
String? categoryOfAction(String actionId) => actionId.startsWith(_actionPrefix)
    ? actionId.substring(_actionPrefix.length)
    : null;

String transactionOfPayload(String? payload) {
  try {
    return ((jsonDecode(payload ?? '') as Map)['t'] as String?) ?? '';
  } on Object {
    return '';
  }
}

/// How to tell the user about a payment, or null when there is nothing new to say (the same payment
/// seen again in another message, or one marked not a payment).
NotificationPlan? planNotification(IngestResult result) {
  if (result.deduped || result.status == 'IGNORED') return null;
  final payload = jsonEncode({'t': result.transactionId});
  final id = notificationId(result.transactionId);

  if (result.status == 'POSTED') {
    return NotificationPlan(
      id: id,
      title: result.title,
      body: result.cashWithdrawal
          ? 'Moved to your Cash account.'
          : 'Categorised automatically.',
      actions: const {},
      payload: payload,
      quiet: true,
    );
  }
  if (result.type == 'INCOME') {
    return NotificationPlan(
      id: id,
      title: result.title,
      body: 'Tap here to see it.',
      actions: const {},
      payload: payload,
      quiet: false,
    );
  }
  return NotificationPlan(
    id: id,
    title: '${result.title}. What type of payment?',
    body: 'Tap a category, or tap here to choose from all of them.',
    actions: {
      for (final q in result.quickPicks.take(maxActions))
        actionFor(q.id): q.name
    },
    payload: payload,
    quiet: false,
  );
}
