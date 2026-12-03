import Foundation

/// Calendar days are "yyyy-MM-dd" strings in America/Toronto, the same as the website (assets/logic.js).
/// Day arithmetic and names are computed from the numbers, so no locale or device time zone can shift a date.
nonisolated enum DateText {
    static let toronto: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "America/Toronto") ?? .gmt
        return calendar
    }()

    private static let months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    private static let weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

    // MARK: Days

    /// Today's calendar date in Ontario.
    static func today(_ now: Date) -> String {
        let parts = toronto.dateComponents([.year, .month, .day], from: now)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    static func isDay(_ text: String) -> Bool { parts(text) != nil }

    /// Whole calendar days from `a` to `b`. `b` later gives a positive number. nil when either is not a day.
    static func daysBetween(_ a: String, _ b: String) -> Int? {
        guard let from = serial(a), let to = serial(b) else { return nil }
        return to - from
    }

    static func addDays(_ day: String, _ count: Int) -> String? {
        guard let start = serial(day) else { return nil }
        let (y, m, d) = civil(start + count)
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    // MARK: Text

    /// "Dec 12"
    static func monthDay(_ day: String) -> String {
        guard let p = parts(day) else { return day }
        return "\(months[p.m - 1]) \(p.d)"
    }

    /// "Mon, Nov 30"
    static func weekdayMonthDay(_ day: String) -> String {
        guard let name = weekday(day) else { return day }
        return "\(name), \(monthDay(day))"
    }

    /// "Dec 1, 2026"
    static func monthDayYear(_ day: String) -> String {
        guard let p = parts(day) else { return day }
        return "\(monthDay(day)), \(p.y)"
    }

    /// "Sat, Dec 12, 2026"
    static func full(_ day: String) -> String {
        guard let name = weekday(day) else { return day }
        return "\(name), \(monthDayYear(day))"
    }

    /// "Closes Fri, Dec 4" inside the closing-soon week, "Closes Dec 12" otherwise.
    static func closes(_ day: String, withWeekday: Bool) -> String {
        "Closes \(withWeekday ? weekdayMonthDay(day) : monthDay(day))"
    }

    /// "7:42 a.m." from "07:42". nil when the text is not a clock time.
    static func clock(_ time: String) -> String? {
        let pieces = time.split(separator: ":")
        guard pieces.count >= 2, let hour = Int(pieces[0]), let minute = Int(pieces[1]),
              (0..<24).contains(hour), (0..<60).contains(minute) else { return nil }
        let twelve = hour % 12 == 0 ? 12 : hour % 12
        return "\(twelve):\(String(format: "%02d", minute)) \(hour < 12 ? "a.m." : "p.m.")"
    }

    /// When something was last checked: "today at 7:42 a.m. ET" only when the feed gave a time, else "today" or "Nov 28".
    static func checked(_ date: FeedDate, today: String) -> String {
        let day = date.day == today ? "today" : monthDay(date.day)
        guard let time = date.time, let clock = clock(time) else { return day }
        return "\(day) at \(clock) ET"
    }

    // MARK: Arithmetic

    private static func parts(_ text: String) -> (y: Int, m: Int, d: Int)? {
        let bytes = Array(text.utf8)
        guard bytes.count == 10, bytes[4] == 45, bytes[7] == 45 else { return nil }
        let digits = bytes.enumerated().filter { $0.offset != 4 && $0.offset != 7 }.map(\.element)
        guard digits.allSatisfy({ $0 >= 48 && $0 <= 57 }),
              let y = Int(text.prefix(4)), let m = Int(text.dropFirst(5).prefix(2)), let d = Int(text.suffix(2)),
              (1...12).contains(m), d >= 1 else { return nil }
        // A real calendar day survives a round trip: 2026-02-30 does not.
        let back = civil(serial(y, m, d))
        guard back.y == y, back.m == m, back.d == d else { return nil }
        return (y, m, d)
    }

    private static func serial(_ text: String) -> Int? {
        parts(text).map { serial($0.y, $0.m, $0.d) }
    }

    /// Days since 1970-01-01 in the proleptic Gregorian calendar.
    private static func serial(_ year: Int, _ month: Int, _ day: Int) -> Int {
        let y = month <= 2 ? year - 1 : year
        let era = (y >= 0 ? y : y - 399) / 400
        let yearOfEra = y - era * 400
        let dayOfYear = (153 * (month + (month > 2 ? -3 : 9)) + 2) / 5 + day - 1
        let dayOfEra = yearOfEra * 365 + yearOfEra / 4 - yearOfEra / 100 + dayOfYear
        return era * 146_097 + dayOfEra - 719_468
    }

    private static func civil(_ serial: Int) -> (y: Int, m: Int, d: Int) {
        let z = serial + 719_468
        let era = (z >= 0 ? z : z - 146_096) / 146_097
        let dayOfEra = z - era * 146_097
        let yearOfEra = (dayOfEra - dayOfEra / 1460 + dayOfEra / 36_524 - dayOfEra / 146_096) / 365
        let dayOfYear = dayOfEra - (365 * yearOfEra + yearOfEra / 4 - yearOfEra / 100)
        let mp = (5 * dayOfYear + 2) / 153
        let day = dayOfYear - (153 * mp + 2) / 5 + 1
        let month = mp < 10 ? mp + 3 : mp - 9
        return (yearOfEra + era * 400 + (month <= 2 ? 1 : 0), month, day)
    }

    private static func weekday(_ day: String) -> String? {
        guard let s = serial(day) else { return nil }
        // 1970-01-01 was a Thursday.
        return weekdays[((s % 7) + 11) % 7]
    }
}
