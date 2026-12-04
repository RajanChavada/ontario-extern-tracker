import EventKit
import EventKitUI
import SwiftUI

/// Frames: posting-detail, posting-detail-talent-pool, posting-detail-closed.
/// One view. The posting's type and what it is today pick the state. The apply button opens the hospital's own page.
/// Spacing follows the frames' markup (screens-v3.1.html, figures A4 to A6).
struct PostingDetailView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    let postingID: String
    @State private var addingToCalendar = false

    private let c = Copy.block("posting")
    private var labels: Contract.FeedCopy.Labels { Contract.shared.feed.labels }
    private var posting: Posting? { app.feed.posting(postingID) }

    /// A posting that is missing from the feed reads as closed.
    var frameID: String {
        guard let posting, let state = app.displayState(posting), state.status != .closed else {
            return "posting-detail-closed"
        }
        return posting.type == .talentPool ? "posting-detail-talent-pool" : "posting-detail"
    }

    var body: some View {
        let closed = frameID == "posting-detail-closed"
        let pool = posting?.type == .talentPool
        VStack(spacing: 0) {
            TopBar(onBack: { app.router.pop() }) {
                if !closed, !pool, let posting, let closes = posting.closesOn {
                    Button { addingToCalendar = true } label: { CircleIcon(icon: .calendar) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Add to calendar")
                        .sheet(isPresented: $addingToCalendar) {
                            CalendarSheet(title: posting.title, day: closes, url: posting.applyLink) { addingToCalendar = false }
                                .ignoresSafeArea()
                        }
                }
                if let link = posting?.sourceLink ?? posting?.applyLink {
                    ShareLink(item: link) { CircleIcon(icon: .share) }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Share")
                }
                if !closed {
                    IconButton(
                        icon: app.saved.isSaved(postingID) ? .bookmarkFilled : .bookmark,
                        label: app.saved.isSaved(postingID) ? "Saved. Tap to remove" : "Save posting"
                    ) { app.toggleSaved(postingID) }
                }
            }
            if let posting, let hospital = app.feed.hospital(posting.hospitalId) {
                content(posting, hospital, closed: closed, pool: pool)
            } else {
                Spacer()
            }
        }
        .screen(frameID)
    }

    // MARK: Pieces

    private func content(_ posting: Posting, _ hospital: Hospital, closed: Bool, pool: Bool) -> some View {
        // The vacancy frame is tighter (.grow padding-top 8, h1 margin 10 0 6) than the pool and closed frames (10, 12 0 8).
        let vacancy = !closed && !pool
        return VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    header(posting, hospital, closed: closed)
                    Text(posting.title)
                        .frameFont(25, .bold, rounded: true, lineHeight: 1.15)
                        .tracking(-0.25)
                        .accessibilityAddTraits(.isHeader)
                        .padding(.top, vacancy ? 10 : 12)
                        .padding(.bottom, vacancy ? 6 : 8)
                    badges(posting, closed: closed, pool: pool)
                    if closed {
                        closedBox(posting).padding(.top, 14).padding(.bottom, 12)
                    } else if pool {
                        poolBox.padding(.top, 14).padding(.bottom, 12)
                    } else {
                        vacancyBox(posting).padding(.top, 10).padding(.bottom, 8)
                        remindRow(posting)
                    }
                    facts(posting, closed: closed, pool: pool).padding(.top, vacancy ? 8 : 0)
                    if vacancy {
                        Text(vacancySource(posting))
                            .frameFont(13, lineHeight: 1.45)
                            .foregroundStyle(Theme.muted)
                            .tint(Theme.ink)
                            .padding(.top, 8)
                        sample(posting).padding(.top, 10)
                    } else {
                        sourceBlock(posting, pool: pool).padding(.top, 12)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, Theme.pad)
                .padding(.top, vacancy ? 8 : 10)
                .padding(.bottom, 16)
            }
            footer(posting, hospital, closed: closed, pool: pool)
        }
    }

    /// Hospital tile and name. The two lines sit in the page's 21 pt line box (15 px text at line-height 1.4).
    private func header(_ posting: Posting, _ hospital: Hospital, closed: Bool) -> some View {
        HStack(spacing: 10) {
            Monogram(initials: hospital.initials).opacity(closed ? 0.6 : 1)
            VStack(alignment: .leading, spacing: 0) {
                Text(hospital.name).frameFont(14, .bold, lineHeight: 1.5)
                Text([hospital.city, closed ? nil : posting.unit].compactMap { $0 }.joined(separator: " · "))
                    .textStyle(.small, lineHeight: 1.68)
                    .foregroundStyle(Theme.muted)
            }
        }
    }

    private func badges(_ posting: Posting, closed: Bool, pool: Bool) -> some View {
        HStack(spacing: 6) {
            if closed {
                Badge(text: labels.statuses["closed"] ?? "", kind: .closed)
            } else if pool {
                Badge(text: labels.types[PostingType.talentPool.rawValue] ?? "", kind: .pool)
                if let seen = posting.firstSeen {
                    Badge(text: Contract.fill(labels.added, ["date": DateText.monthDay(seen).uppercased()]), kind: .plain)
                }
            } else {
                if let seen = posting.firstSeen, let before = app.saved.previousVisitDay, seen > before {
                    Badge(text: labels.new, kind: .new)
                }
                if let type = labels.types[posting.type.rawValue] { Badge(text: type, kind: .plain) }
            }
            if app.feed.isSample { SampleTag() }
        }
    }

    /// `.box` padding 9 14, inside its 1.5 pt border.
    private func vacancyBox(_ posting: Posting) -> some View {
        let state = app.displayState(posting)
        return VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(c["closingDate"]).textStyle(.small)
                Spacer(minLength: 6)
                Text(c["fromPosting"]).textStyle(.small)
            }
            .foregroundStyle(Theme.muted)
            if let closes = posting.closesOn {
                HStack {
                    Text(DateText.full(closes)).frameFont(24, .heavy, rounded: true, lineHeight: 1.2).tracking(-0.24)
                    Spacer(minLength: 6)
                    if let days = state?.daysLeft, days > 0 {
                        Text(days == 1 ? HomeCopy.shared.dayLeft : Contract.fill(HomeCopy.shared.daysLeft, ["n": days]))
                            .frameFont(14, .bold)
                    }
                }
                .padding(.top, 2)
                if state?.showTimeNotStated == true {
                    let by = DateText.addDays(closes, -1).map(DateText.monthDay) ?? DateText.monthDay(closes)
                    Text(labels.timeNotStatedApp + " " + Contract.fill(labels.applyBy, ["date": by])).frameFont(13.5)
                }
            } else {
                Text(labels.noClosingDate).frameFont(24, .heavy, rounded: true, lineHeight: 1.2).padding(.top, 2)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 14 + Theme.border)
        .padding(.vertical, 9 + Theme.border)
        .box()
    }

    /// The reminder row (`.set`). The switch schedules or cancels this posting's day-before reminder.
    @ViewBuilder
    private func remindRow(_ posting: Posting) -> some View {
        if let closes = posting.closesOn, let day = DateText.addDays(closes, -1) {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(c["remind"]).textStyle(.row)
                    Text(c("remindDetail", ["date": DateText.weekdayMonthDay(day)]))
                        .textStyle(.rowDetail, lineHeight: 1.25)
                        .foregroundStyle(Theme.muted)
                }
                .padding(.vertical, 5)
                .frame(maxWidth: .infinity, alignment: .leading)
                Toggle(isOn: Binding(
                    get: { app.saved.hasReminder(postingID) },
                    set: { on in Task { await app.setReminder(postingID, on: on, askIOS: true) } }
                )) { Text(c["remind"]) }
                    .toggleStyle(SwitchStyle())
                    .labelsHidden()
            }
            .frame(minHeight: Theme.minTap)
            .padding(.horizontal, 14 + Theme.border)
            .padding(.vertical, Theme.border)
            .box(fill: Theme.white)
            .accessibilityElement(children: .combine)
        }
    }

    /// The dashed talent pool label: padding 13 14 6 inside a 2 pt dashed border.
    private var poolBox: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(highlighted(labels.poolBoxTitle)).frameFont(18, .heavy, rounded: true, lineHeight: 1.25)
            Text(labels.poolBoxBody).frameFont(13.5).padding(.top, 6)
            Button {
                if let url = siteURL("/guides") { openURL(url) }
            } label: {
                Text(c["poolDiff"])
                    .frameFont(14, .semibold)
                    .underline()
                    .foregroundStyle(Theme.ink)
                    .multilineTextAlignment(.leading)
                    .padding(.trailing, 8)
                    .frame(minHeight: Theme.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 13 + 2)
        .padding(.horizontal, 14 + 2)
        .padding(.bottom, 6 + 2)
        .background(RoundedRectangle(cornerRadius: Theme.radius.box).fill(Theme.white))
        .overlay(RoundedRectangle(cornerRadius: Theme.radius.box).strokeBorder(Theme.navy, style: StrokeStyle(lineWidth: 2, dash: [6, 4])))
    }

    /// The closed box: padding 12 14 on a 5% navy wash.
    private func closedBox(_ posting: Posting) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(c["closedTitle"]).textStyle(.small)
                Spacer(minLength: 6)
                Text(c["fromPosting"]).textStyle(.small)
            }
            .foregroundStyle(Theme.muted)
            if let closes = posting.closesOn {
                Text(c("closedOn", ["date": DateText.full(closes)]))
                    .frameFont(24, .heavy, rounded: true, lineHeight: 1.2)
                    .tracking(-0.24)
                    .padding(.top, 2)
            }
            Text(labels.closedBody).frameFont(13.5)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 14 + Theme.border)
        .padding(.vertical, 12 + Theme.border)
        .box(fill: Theme.navy.opacity(0.05))
    }

    /// `.facts`: label left, value right, a hairline above and below every row.
    private func facts(_ posting: Posting, closed: Bool, pool: Bool) -> some View {
        // (label, value, value is a muted placeholder)
        let openTo = (c["openTo"], posting.openTo ?? c["notListed"], posting.openTo == nil)
        let rows: [(String, String, Bool)] = {
            if closed {
                return [(c["firstSeen"], posting.firstSeen.map(DateText.monthDayYear) ?? "", false),
                        (c["unit"], posting.unit ?? "", false),
                        openTo]
            }
            if pool {
                return [(c["closingDate"], labels.noClosingDate, true),
                        (c["added"], posting.firstSeen.map(DateText.monthDayYear) ?? "", false),
                        openTo]
            }
            return [openTo]
        }()
        return VStack(spacing: 0) {
            Theme.line.frame(height: 1)
            ForEach(Array(rows.filter { !$0.1.isEmpty }.enumerated()), id: \.offset) { _, row in
                HStack(alignment: .firstTextBaseline, spacing: 16) {
                    Text(row.0).frameFont(14).foregroundStyle(Theme.muted).fixedSize()
                    Spacer(minLength: 0)
                    Text(row.1).frameFont(14, .semibold)
                        .multilineTextAlignment(.trailing)
                        .foregroundStyle(row.2 ? Theme.muted : Theme.navy)
                }
                .padding(.vertical, 6)
                .accessibilityElement(children: .combine)
                Theme.line.frame(height: 1)
            }
        }
    }

    /// Pool and closed: a SOURCE label, the link on its own line, then the last-checked paragraph.
    private func sourceBlock(_ posting: Posting, pool: Bool) -> some View {
        let tail = pool ? c("poolStamp", ["date": DateText.monthDay(posting.firstSeen ?? "")]) : c["stayUp"]
        return VStack(alignment: .leading, spacing: 0) {
            Text(c["sourceHeader"])
                .textStyle(.label, lineHeight: 1.45)
                .tracking(0.69)
                .foregroundStyle(Theme.muted)
                .padding(.bottom, 3)
            Text(link(sourceText(posting), posting.sourceLink, strong: true))
                .frameFont(14, lineHeight: 1.5)
                .tint(Theme.ink)
            Text(stamp(posting) + AttributedString(". \(tail) ") + link(c["somethingWrong"], contactURL))
                .frameFont(13, lineHeight: 1.45)
                .foregroundStyle(Theme.muted)
                .tint(Theme.ink)
                .padding(.top, 4)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// "Source: <link>. First seen Dec 1, 2026. Last checked <b>…</b>. The hospital's page is the final word. <link>"
    private func vacancySource(_ posting: Posting) -> AttributedString {
        var text = AttributedString("\(c["source"]): ") + link(sourceText(posting), posting.sourceLink, strong: true) + AttributedString(". ")
        if let seen = posting.firstSeen {
            text += AttributedString("\(c["firstSeen"]) \(DateText.monthDayYear(seen)). ")
        }
        return text + stamp(posting) + AttributedString(". \(labels.finalWord) ") + link(c["somethingWrong"], contactURL)
    }

    /// The free sample block (`.card.passcard`, padding 8 12 0): the first free question and the locked count.
    @ViewBuilder
    private func sample(_ posting: Posting) -> some View {
        if let set = app.publicSet(for: .posting(id: posting.id)), set.isShowable, let first = set.shownFree.first {
            let locked = app.hasPass ? 0 : set.lockedCount
            let questions = Contract.shared.questions
            VStack(alignment: .leading, spacing: 0) {
                Button { app.router.push(.questions(.posting(id: posting.id), startAtLocked: false)) } label: {
                    VStack(alignment: .leading, spacing: 0) {
                        HStack {
                            Text(c("freeSample", ["free": set.shownFree.count, "total": set.total]))
                                .frameFont(14.5, .bold, rounded: true)
                            Spacer(minLength: 6)
                            Badge(text: (questions.categories[first.category.rawValue]?.type ?? "").uppercased(), kind: .plain)
                        }
                        .frame(minHeight: 22)
                        Text(questions.label).frameFont(10.5).foregroundStyle(Theme.muted)
                        if let template = SourcedPublic.template {
                            Text(Contract.fill(template, ["date": DateText.monthDayYear(set.info.generatedOn)]))
                                .frameFont(10.5)
                                .foregroundStyle(Theme.muted)
                        }
                        Text(first.prompt)
                            .frameFont(13.5, .semibold)
                            .padding(.top, 4)
                            .padding(.bottom, 3)
                        Text(c("seeAllFree", ["n": set.shownFree.count]))
                            .frameFont(12.5, .semibold, lineHeight: 1.68)
                            .underline()
                            .foregroundStyle(Theme.ink)
                    }
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.bottom, 7)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                if locked > 0 {
                    Theme.line.frame(height: 1)
                    Button { app.router.push(.questions(.posting(id: posting.id), startAtLocked: true)) } label: {
                        HStack(spacing: 8) {
                            LockTile()
                            VStack(alignment: .leading, spacing: 0) {
                                Text(c("moreWithPass", ["n": locked])).frameFont(11.5, .bold, lineHeight: 1.3)
                                Text(breakdown(set.locked)).frameFont(11.5, lineHeight: 1.3)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            Badge(text: PassBadge.text, kind: .pass)
                        }
                        .frame(minHeight: Theme.minTap)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.horizontal, 12 + Theme.border)
            .padding(.top, 8 + Theme.border)
            .padding(.bottom, Theme.border)
            .card(tinted: true)
        } else if !app.generalSets.isEmpty {
            // No set for this posting: point to the practice sets for every posting.
            Button { app.router.push(.practiceSets) } label: {
                VStack(alignment: .leading, spacing: 0) {
                    Text(c["generalTitle"]).frameFont(14.5, .bold, rounded: true)
                    Text(Contract.shared.questions.label).frameFont(10.5).foregroundStyle(Theme.muted)
                    Text(c("generalBody", ["n": app.generalSets.count])).frameFont(13.5, .semibold).padding(.top, 4)
                    Text(c["generalOpen"]).frameFont(12.5, .semibold, lineHeight: 1.68).underline().foregroundStyle(Theme.ink)
                }
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 12 + Theme.border)
                .padding(.top, 8 + Theme.border)
                .padding(.bottom, 7 + Theme.border)
                .card(tinted: true)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
    }

    /// "4 behavioural · 2 scenarios · 1 prioritization"
    private func breakdown(_ locked: [LockedSummary]) -> String {
        locked.filter { $0.count > 0 }.map { summary in
            "\(summary.count) \((Contract.shared.questions.categories[summary.category.rawValue]?.chip ?? "").lowercased())"
        }
        .joined(separator: " · ")
    }

    // MARK: Text pieces

    private var contactURL: URL? { URL(string: "mailto:\(Contract.shared.brand.contactEmail)") }

    private func siteURL(_ path: String) -> URL? {
        let site = Contract.shared.brand.site
        return URL(string: (site.hasPrefix("http") ? site : "https://" + site) + path)
    }

    private func sourceText(_ posting: Posting) -> String {
        posting.sourceURL.replacingOccurrences(of: "https://", with: "")
    }

    /// An underlined ink link inside a paragraph. SwiftUI opens it with the environment's openURL.
    private func link(_ title: String, _ url: URL?, strong: Bool = false) -> AttributedString {
        var piece = AttributedString(title)
        piece.link = url
        piece.foregroundColor = Theme.ink
        piece.underlineStyle = .single
        if strong { piece.inlinePresentationIntent = .stronglyEmphasized }
        return piece
    }

    /// "Last checked today at 7:42 a.m. ET" with the time in bold navy.
    private func stamp(_ posting: Posting) -> AttributedString {
        var text = Contract.styled(labels.lastChecked, ["when": DateText.checked(posting.lastChecked, today: app.today)], bold: ["when"])
        let bold = text.runs.filter { $0.inlinePresentationIntent == .stronglyEmphasized }.map(\.range)
        for range in bold { text[range].foregroundColor = Theme.navy }
        return text
    }

    /// "This is a talent pool, not a posted vacancy." with the part after the comma marked in yellow.
    private func highlighted(_ title: String) -> AttributedString {
        var text = AttributedString(title)
        if let comma = text.range(of: ", ") {
            text[comma.upperBound...].backgroundColor = Theme.yellow
        }
        return text
    }

    // MARK: Bottom bar

    /// `.sticky`: a white bar with a navy top line, padding 10 20 34. Like the tab bar, it runs 5 pt into the
    /// home-indicator area, because the device's top safe area is 5 pt taller than the frames'.
    private func footer(_ posting: Posting, _ hospital: Hospital, closed: Bool, pool: Bool) -> some View {
        VStack(spacing: 0) {
            if closed {
                Button(labels.closedAction) {}
                    .buttonStyle(SecondaryButtonStyle(off: true))
                    .disabled(true)
                TextLink(title: c("seeOpenAt", ["hospital": hospital.shortName])) { app.router.open([], in: .openings) }
                    .padding(.top, 2)
            } else {
                let host = posting.applyHost ?? labels.applyOnFallbackHost
                let title = Contract.fill(pool ? labels.joinPoolApp : labels.applyOn, ["host": host])
                Group {
                    if pool {
                        Button { if let link = posting.applyLink { openURL(link) } } label: {
                            HStack(spacing: 8) { Text(title); Icon.external.image() }
                        }
                        .buttonStyle(SecondaryButtonStyle())
                    } else {
                        PrimaryButton(title: title, trailing: .external) {
                            if let link = posting.applyLink { openURL(link) }
                        }
                    }
                }
                .disabled(posting.applyLink == nil)
                Text(labels.applyNote)
                    .textStyle(.tiny)
                    .foregroundStyle(Theme.muted)
                    .multilineTextAlignment(.center)
                    .padding(.top, 8)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, Theme.pad)
        .padding(.top, 10 + Theme.border)
        .padding(.bottom, -5)
        .background(Theme.white.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Theme.navy.frame(height: Theme.border) }
    }
}

/// "Sourced from public pages · generated {date}". The app block of the contract has no copy for this line yet,
/// so it is read from the website's copy in the same bundled contract.json.
nonisolated private enum SourcedPublic {
    private struct Root: Decodable {
        struct Web: Decodable { let sourcedPublic: String }
        let web: Web
    }

    static let template: String? = {
        guard let url = Bundle.main.url(forResource: "contract", withExtension: "json"),
              let data = try? Data(contentsOf: url) else { return nil }
        return (try? JSONDecoder().decode(Root.self, from: data))?.web.sourcedPublic
    }()
}

/// The round 44 pt icon look of `IconButton`, for a ShareLink or a sheet button.
private struct CircleIcon: View {
    let icon: Icon

    var body: some View {
        icon.image()
            .foregroundStyle(Theme.navy)
            .frame(width: Theme.minTap, height: Theme.minTap)
            .background(Circle().fill(Theme.white))
            .overlay(Circle().strokeBorder(Theme.navy, lineWidth: Theme.border))
    }
}

/// Apple's own new-event sheet, filled in with the closing day. It runs outside the app, so it needs no calendar access.
private struct CalendarSheet: UIViewControllerRepresentable {
    let title: String
    /// "yyyy-MM-dd"
    let day: String
    let url: URL?
    let onDone: () -> Void

    func makeUIViewController(context: Context) -> EKEventEditViewController {
        let store = EKEventStore()
        let event = EKEvent(eventStore: store)
        event.title = title
        event.isAllDay = true
        let parts = day.split(separator: "-").compactMap { Int($0) }
        if parts.count == 3, let date = Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2])) {
            event.startDate = date
            event.endDate = date
        }
        event.url = url
        let controller = EKEventEditViewController()
        controller.eventStore = store
        controller.event = event
        controller.editViewDelegate = context.coordinator
        return controller
    }

    func updateUIViewController(_ controller: EKEventEditViewController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(onDone: onDone) }

    final class Coordinator: NSObject, EKEventEditViewDelegate {
        let onDone: () -> Void
        init(onDone: @escaping () -> Void) { self.onDone = onDone }

        func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
            onDone()
        }
    }
}

/// Text at a size the markup sets inline, padded to its CSS line box the same way `textStyle` does.
private struct FrameFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    let weight: Font.Weight
    let rounded: Bool
    let lineHeight: CGFloat

    init(size: CGFloat, weight: Font.Weight, rounded: Bool, lineHeight: CGFloat) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
        self.weight = weight
        self.rounded = rounded
        self.lineHeight = lineHeight
    }

    /// The font's own line height, measured with the rounded face when the text uses it.
    private var naturalLineHeight: CGFloat {
        let uiWeight: UIFont.Weight = switch weight {
        case .heavy: .heavy
        case .bold: .bold
        case .semibold: .semibold
        default: .regular
        }
        let font = UIFont.systemFont(ofSize: size, weight: uiWeight)
        guard rounded, let descriptor = font.fontDescriptor.withDesign(.rounded) else { return font.lineHeight }
        return UIFont(descriptor: descriptor, size: size).lineHeight
    }

    func body(content: Content) -> some View {
        // When the font's own line is taller than the CSS line box (large rounded titles), trim the half-leading.
        let extra = size * lineHeight - naturalLineHeight
        content
            .font(.system(size: size, weight: weight, design: rounded ? .rounded : .default))
            .lineSpacing(max(0, extra))
            .padding(.vertical, extra / 2)
    }
}

private extension View {
    func frameFont(_ size: CGFloat, _ weight: Font.Weight = .regular, rounded: Bool = false, lineHeight: CGFloat = 1.4) -> some View {
        modifier(FrameFont(size: size, weight: weight, rounded: rounded, lineHeight: lineHeight))
    }
}
