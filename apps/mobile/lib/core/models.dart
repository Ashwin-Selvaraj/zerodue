import 'sms_parser.dart';

class QuickPick {
  const QuickPick(this.id, this.name);
  final String id;
  final String name;

  Map<String, Object> toJson() => {'id': id, 'name': name};
  factory QuickPick.fromJson(Map<String, Object?> json) =>
      QuickPick(json['id']! as String, json['name']! as String);
}

/// A spending warning the server attached to a payment: the savings room is nearly or fully used.
class SpendingWarning {
  const SpendingWarning({
    required this.id,
    required this.level,
    required this.title,
    required this.body,
  });

  /// Stable per cycle and level, so a repeat replaces the earlier notification.
  final String id;

  /// `headsUp`, `close` or `over`.
  final String level;
  final String title;
  final String body;

  factory SpendingWarning.fromJson(Map<String, Object?> json) =>
      SpendingWarning(
        id: json['id']! as String,
        level: json['level']! as String,
        title: json['title']! as String,
        body: json['body']! as String,
      );
}

/// An active project (a car, a home build, a trip) a payment can be put in.
class PhoneProject {
  const PhoneProject(this.id, this.name, this.stages);
  final String id;
  final String name;
  final List<String> stages;

  factory PhoneProject.fromJson(Map<String, Object?> json) => PhoneProject(
        json['id']! as String,
        json['name']! as String,
        (json['stages']! as List<Object?>).cast<String>(),
      );
}

/// What the server says about a captured payment.
class IngestResult {
  const IngestResult({
    required this.transactionId,
    required this.type,
    required this.deduped,
    required this.status,
    required this.categoryId,
    required this.quickPicks,
    required this.title,
    this.warning,
    this.cashWithdrawal = false,
  });

  final String transactionId;

  /// `EXPENSE` or `INCOME`.
  final String type;

  /// The payment was already known (a retry, or the same payment in another message).
  final bool deduped;

  /// `PENDING_CATEGORY`, `POSTED` or `IGNORED`.
  final String status;
  final String? categoryId;
  final List<QuickPick> quickPicks;

  /// For the notification: "₹450 paid to SHELL".
  final String title;

  /// Set when this payment used up part of the monthly spending room.
  final SpendingWarning? warning;

  /// Cash taken out at an ATM, recorded as a move to the Cash account.
  final bool cashWithdrawal;

  factory IngestResult.fromJson(Map<String, Object?> json) => IngestResult(
        transactionId: json['transactionId']! as String,
        type: json['type']! as String,
        deduped: json['deduped']! as bool,
        status: json['status']! as String,
        categoryId: json['categoryId'] as String?,
        quickPicks: (json['quickPicks']! as List<Object?>)
            .map((q) => QuickPick.fromJson((q! as Map).cast<String, Object?>()))
            .toList(),
        title: json['title']! as String,
        cashWithdrawal: json['cashWithdrawal'] == true,
        warning: json['warning'] == null
            ? null
            : SpendingWarning.fromJson(
                (json['warning']! as Map).cast<String, Object?>()),
      );
}

/// One payment message waiting to be sent to the server.
class PaymentEvent {
  const PaymentEvent({
    required this.clientEventId,
    required this.senderId,
    required this.receivedAt,
    required this.messageHash,
    required this.parsed,
  });

  final String clientEventId;
  final String senderId;

  /// ISO time with an offset.
  final String receivedAt;
  final String messageHash;
  final ParsedPayment parsed;

  Map<String, Object> toJson() => {
        'clientEventId': clientEventId,
        'senderId': senderId,
        'receivedAt': receivedAt,
        'messageHash': messageHash,
        'parsed': parsed.toJson(),
      };

  factory PaymentEvent.fromJson(Map<String, Object?> json) => PaymentEvent(
        clientEventId: json['clientEventId']! as String,
        senderId: json['senderId']! as String,
        receivedAt: json['receivedAt']! as String,
        messageHash: json['messageHash']! as String,
        parsed: ParsedPayment.fromJson(
            (json['parsed']! as Map).cast<String, Object?>()),
      );
}

/// What the phone remembers about being paired.
class Session {
  const Session({
    required this.apiUrl,
    required this.deviceToken,
    required this.deviceId,
    required this.salt,
    this.allowList = defaultAllowList,
    this.quickPicks = const [],
    this.webUrl,
  });

  static const defaultAllowList = [
    '*-ICICI*',
    '*-SBI*',
    '*-BOB*',
    '*-BARODA*',
    '*-KVB*',
    '*-KARUR*',
  ];

  final String apiUrl;
  final String deviceToken;
  final String deviceId;

  /// Random per install: mixed into message hashes so the server cannot recognise a message by its text alone.
  final String salt;
  final List<String> allowList;
  final List<QuickPick> quickPicks;

  /// Where the ZeroDue web app is, so the app can show it inside itself. Null until it is known.
  final String? webUrl;

  Session withWebUrl(String? url) => Session(
        apiUrl: apiUrl,
        deviceToken: deviceToken,
        deviceId: deviceId,
        salt: salt,
        allowList: allowList,
        quickPicks: quickPicks,
        webUrl: url,
      );

  Session copyWith({List<String>? allowList, List<QuickPick>? quickPicks}) =>
      Session(
        apiUrl: apiUrl,
        deviceToken: deviceToken,
        deviceId: deviceId,
        salt: salt,
        allowList: allowList ?? this.allowList,
        quickPicks: quickPicks ?? this.quickPicks,
        webUrl: webUrl,
      );

  Map<String, Object> toJson() => {
        'apiUrl': apiUrl,
        'deviceToken': deviceToken,
        'deviceId': deviceId,
        'salt': salt,
        'allowList': allowList,
        'quickPicks': quickPicks.map((q) => q.toJson()).toList(),
        if (webUrl != null) 'webUrl': webUrl!,
      };

  factory Session.fromJson(Map<String, Object?> json) => Session(
        apiUrl: json['apiUrl']! as String,
        deviceToken: json['deviceToken']! as String,
        deviceId: json['deviceId']! as String,
        salt: json['salt']! as String,
        allowList: (json['allowList'] as List<Object?>? ?? defaultAllowList)
            .cast<String>(),
        quickPicks: (json['quickPicks'] as List<Object?>? ?? [])
            .map((q) => QuickPick.fromJson((q! as Map).cast<String, Object?>()))
            .toList(),
        webUrl: json['webUrl'] as String?,
      );
}
