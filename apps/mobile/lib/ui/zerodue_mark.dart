import 'dart:math' as math;

import 'package:flutter/material.dart';

/// The ZeroDue colours (also used by the theme).
class Brand {
  static const green = Color(0xFF1F4D3C);
  static const greenOnDark = Color(0xFF6FB28F);
  static const paper = Color(0xFFF6F1E7);
  static const ink = Color(0xFF1D1A16);
  static const darkPaper = Color(0xFF15130F);
  static const darkInk = Color(0xFFEFE8DA);
  static const marigold = Color(0xFFE39B0B);
}

/// The ZeroDue mark: a zero sitting on the double rule drawn under a final total. Animated, the ring
/// draws itself closed and the two rules slide in after it, then it wipes and starts again. When the
/// phone is set to reduce motion it stays as the finished mark.
class ZeroDueMark extends StatefulWidget {
  const ZeroDueMark({super.key, this.size = 56, this.animated = true});
  final double size;
  final bool animated;

  @override
  State<ZeroDueMark> createState() => _ZeroDueMarkState();
}

class _ZeroDueMarkState extends State<ZeroDueMark>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
      vsync: this, duration: const Duration(milliseconds: 2000));
  bool _moving = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final wanted = widget.animated && !MediaQuery.of(context).disableAnimations;
    if (wanted && !_moving) {
      _controller.repeat();
    } else if (!wanted && _moving) {
      _controller.stop();
    }
    _moving = wanted;
  }

  @override
  void didUpdateWidget(ZeroDueMark old) {
    super.didUpdateWidget(old);
    didChangeDependencies();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Semantics(
      label: 'ZeroDue',
      child: ExcludeSemantics(
        child: RepaintBoundary(
          child: AnimatedBuilder(
            animation: _controller,
            builder: (context, _) => CustomPaint(
              size: Size.square(widget.size),
              painter: MarkPainter(
                // the finished mark when not moving: all parts fully drawn
                progress: _moving ? _controller.value : 0.6,
                ink: dark ? Brand.darkInk : Brand.green,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// How much of a part to show at a moment in the animation: it draws from [from] to [to], holds, then
/// wipes away from [wipeFrom] to the end. Returns the start and end of what is visible, 0 to 1.
({double start, double end}) visibleSpan(
    double t, double from, double to, double wipeFrom) {
  double ease(double x) => Curves.easeInOut.transform(x.clamp(0.0, 1.0));
  final end = ease((t - from) / (to - from));
  final start = t <= wipeFrom ? 0.0 : ease((t - wipeFrom) / (1 - wipeFrom));
  return (start: start, end: end);
}

class MarkPainter extends CustomPainter {
  MarkPainter({required this.progress, required this.ink});
  final double progress;
  final Color ink;

  @override
  void paint(Canvas canvas, Size size) {
    final unit = size.width / 108;
    canvas
      ..scale(unit)
      // the same placement as the web and app icons: 80% of the square, centred
      ..translate(54, 54)
      ..scale(0.8)
      ..translate(-54, -54);

    Paint stroke(Color color, double width) => Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = width
      ..strokeCap = StrokeCap.round;

    final ring = visibleSpan(progress, 0, 0.45, 0.8);
    if (ring.end > ring.start) {
      canvas.drawArc(
        Rect.fromCircle(center: const Offset(54, 45), radius: 19),
        -math.pi / 2 + 2 * math.pi * ring.start,
        2 * math.pi * (ring.end - ring.start),
        false,
        stroke(ink, 11),
      );
    }
    void rule(double y, Color color, ({double start, double end}) span) {
      if (span.end <= span.start) return;
      canvas.drawLine(Offset(26 + 56 * span.start, y),
          Offset(26 + 56 * span.end, y), stroke(color, 5));
    }

    rule(74, ink, visibleSpan(progress, 0.35, 0.55, 0.82));
    rule(85, Brand.marigold, visibleSpan(progress, 0.43, 0.63, 0.84));
  }

  @override
  bool shouldRepaint(MarkPainter old) =>
      old.progress != progress || old.ink != ink;
}

/// The mark with a line under it, for a screen or a section that is waiting for something.
class ZeroDueLoading extends StatelessWidget {
  const ZeroDueLoading({super.key, this.label = 'Loading…', this.size = 72});
  final String label;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Semantics(
        liveRegion: true,
        label: label,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ZeroDueMark(size: size),
            const SizedBox(height: 8),
            ExcludeSemantics(
              child: Text(label, style: Theme.of(context).textTheme.bodyMedium),
            ),
          ],
        ),
      ),
    );
  }
}
