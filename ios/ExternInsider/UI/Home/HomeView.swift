import SwiftUI

/// The openings feed. One view covers four frames, chosen by state:
/// - home-empty: nothing is open and nothing is unconfirmed.
/// - home-stale: at least one hospital is past its fresh-until day.
/// - home: the student has visited on an earlier day, so the list leads with what is new since then.
/// - home-first-run: no earlier visit. The list is "Open postings", with the email signup card until it is closed.
struct HomeView: View {
    private enum Filter { case all, new, closing, pools }

    @Environment(AppModel.self) private var app
    @State private var filter: Filter = .all
    @State private var showsClosed = false
    @State private var email = ""
    @State private var signingUp = false

    private var copy: HomeCopy { .shared }
    private var labels: Contract.FeedCopy.Labels { Contract.shared.feed.labels }

    var body: some View {
        let sections = HomeSections(feed: app.feed, today: app.today, previousVisit: app.saved.previousVisitDay)
        let isEmpty = sections.open.isEmpty && sections.unconfirmed.isEmpty
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header
                if isEmpty {
                    emptyState(sections)
                } else {
                    // The check line has a 4 pt margin under it; the stale banner that replaces it has none.
                    checkLine(sections).padding(.bottom, sections.staleHospitals.isEmpty ? 4 : 0)
                    if app.emailSignupOpen, !sections.isReturning, !app.saved.emailCardDismissed {
                        emailCard.padding(.top, 2).padding(.bottom, 6)
                    }
                    chips(sections)
                    list(sections)
                }
            }
            .padding(.horizontal, Theme.pad)
            .padding(.bottom, 16)
        }
        .screen(frameID(sections, isEmpty: isEmpty))
    }

    private func frameID(_ sections: HomeSections, isEmpty: Bool) -> String {
        if isEmpty { return "home-empty" }
        if !sections.staleHospitals.isEmpty { return "home-stale" }
        return sections.isReturning ? "home" : "home-first-run"
    }

    // MARK: Header and check line

    private var header: some View {
        HStack(spacing: 6) {
            Image(.logo).resizable().scaledToFit().frame(width: 32, height: 32).accessibilityHidden(true)
            Text(Contract.shared.brand.name).textStyle(.wordmark).accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            IconButton(icon: .bell, label: TabsCopy.shared.alerts) {
                if app.pushStatus == .undetermined, !app.saved.primingShown {
                    app.router.push(.notificationPriming(savedPostingID: nil))
                } else {
                    app.router.push(.alerts)
                }
            }
        }
        .frame(minHeight: Theme.minTap)
    }

    /// "All 16 hospitals checked today, oldest 7:42 a.m." A time is printed only when the feed gave one.
    /// `emphasized` sets the day and time in bold, as the check line does; the stale banner's line is plain.
    private func checkedText(_ template: String, count: Int, oldest: FeedDate?, emphasized: Bool = true) -> AttributedString {
        guard let oldest else { return AttributedString() }
        let isToday = oldest.day == app.today
        let when = isToday ? copy.whenToday : Contract.fill(copy.whenSince, ["date": DateText.monthDay(oldest.day)])
        var text = Contract.styled(template, ["count": String(count), "when": when], bold: emphasized ? ["when"] : [])
        if isToday, let clock = oldest.time.flatMap(DateText.clock) {
            text += Contract.styled(copy.checkedOldest, ["time": clock], bold: emphasized ? ["time"] : [])
        }
        return text
    }

    @ViewBuilder
    private func checkLine(_ sections: HomeSections) -> some View {
        if sections.staleHospitals.isEmpty {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Icon.check.image(size: 16)
                Text(checkedText(copy.checkedAll, count: sections.hospitalCount, oldest: sections.oldestFreshCheck))
                    .textStyle(.small)
            }
            .accessibilityElement(children: .combine)
        } else {
            // CSS padding 8 12, plus the 1.5 pt border. The banner has no margin: the chips follow it directly.
            let inset = EdgeInsets(top: 8 + Theme.border, leading: 12 + Theme.border, bottom: 8 + Theme.border, trailing: 12 + Theme.border)
            Notice(padding: inset) { Text(staleText(sections)) }
        }
    }

    /// The stale banner names the hospital and the date, then says how fresh the rest are.
    private func staleText(_ sections: HomeSections) -> AttributedString {
        let stale = sections.staleHospitals
        let oldestDay = stale.map(\.lastChecked.day).min() ?? app.today
        let date = DateText.weekdayMonthDay(oldestDay)
        let title = stale.count == 1
            ? Contract.fill(labels.staleTitle, ["hospital": stale[0].shortName, "date": date])
            : Contract.fill(copy.staleManyTitle, ["count": stale.count, "date": date])
        var text = Contract.bold(title) + AttributedString(" " + labels.staleBody)
        let others = sections.hospitalCount - stale.count
        if others > 0 {
            var rest = AttributedString("\n") + checkedText(copy.checkedOthers, count: others, oldest: sections.oldestFreshCheck, emphasized: false)
            rest.foregroundColor = Theme.muted
            text += rest
        }
        return text
    }

    // MARK: Email signup card (first run only)

    private var emailCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text(Contract.shared.email.cardTitle).font(.system(size: 15, weight: .bold, design: .rounded))
                Spacer(minLength: 6)
                Button {
                    app.saved.emailCardDismissed = true
                } label: {
                    Icon.close.image().frame(width: Theme.minTap, height: Theme.minTap).contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.trailing, -10)
                .padding(.top, -4)
                .padding(.bottom, -8)
                .accessibilityLabel("Dismiss")
            }
            HStack(spacing: 8) {
                EmailField(email: $email)
                Button {
                    signUp()
                } label: {
                    // The markup's 14 pt side padding sits inside a 2 pt border the style draws inside the button.
                    Text(Contract.shared.email.buttons.app).padding(.horizontal, Theme.buttonBorder)
                }
                .buttonStyle(PrimaryButtonStyle(small: true, minHeight: 46))
                .disabled(signingUp || !EmailField.looksValid(email))
            }
            SenderLine(privacyTitle: copy.privacyPolicy)
        }
        // CSS padding 6 12 10, plus the 1.5 pt border the card draws inside.
        .padding(.horizontal, 12 + Theme.border)
        .padding(.top, 6 + Theme.border)
        .padding(.bottom, 10 + Theme.border)
        .card(tinted: true)
    }

    /// Pressing the button is the consent. Nothing is ticked for the student.
    private func signUp() {
        let address = email.trimmingCharacters(in: .whitespaces)
        signingUp = true
        Task {
            defer { signingUp = false }
            guard (try? await app.account.signup(email: address, surface: .firstOpen)) != nil else { return }
            app.saved.emailCardDismissed = true
            app.router.push(.emailConfirm(email: address))
        }
    }

    // MARK: Chips and lists

    private func chips(_ sections: HomeSections) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                chip(copy.chipAll, sections.open.count, .all)
                chip(copy.chipNew, sections.newPostingCount, .new)
                chip(copy.chipClosing, sections.closingSoon.count, .closing)
                chip(copy.chipPools, sections.pools.count, .pools)
            }
        }
    }

    private func chip(_ template: String, _ count: Int, _ value: Filter) -> some View {
        Chip(title: Contract.fill(template, ["n": count]), isOn: filter == value) { filter = value }
    }

    @ViewBuilder
    private func list(_ sections: HomeSections) -> some View {
        switch filter {
        case .new:
            rows(sections.newItems.filter { !$0.isPool })
        case .closing:
            rows(sections.closingSoon)
        case .pools:
            rows(sections.pools)
        case .all:
            if sections.isReturning {
                returningList(sections)
            } else {
                section(copy.openPostings, note: Contract.fill(copy.openPostingsNote, ["n": sections.vacancies.count]), sections.vacancies)
                section(copy.talentPools, sections.pools)
            }
            section(labels.statuses["unconfirmed"] ?? "", sections.unconfirmed)
            closedLink(sections)
        }
    }

    @ViewBuilder
    private func returningList(_ sections: HomeSections) -> some View {
        let new = sections.newItems
        let newIDs = Set(new.map(\.id))
        let soon = sections.closingSoon.filter { !newIDs.contains($0.id) }
        let shown = newIDs.union(soon.map(\.id))
        let newNote = [
            sections.newPostingCount > 0 ? Contract.counted(copy.newPostings, sections.newPostingCount) : nil,
            sections.newPoolCount > 0 ? Contract.counted(copy.newPools, sections.newPoolCount) : nil,
        ].compactMap { $0 }.joined(separator: " · ")

        section(
            Contract.fill(copy.newSince, ["date": DateText.monthDay(sections.previousVisit ?? app.today)]),
            note: newNote, highlighted: true, new
        )
        section(copy.closingSoon, note: Contract.fill(copy.closingSoonNote, ["days": copy.closingSoonDays]), soon)
        section(copy.openPostings, sections.vacancies.filter { !shown.contains($0.id) })
        section(copy.talentPools, sections.pools.filter { !shown.contains($0.id) })
    }

    @ViewBuilder
    private func section(_ title: String, note: String? = nil, highlighted: Bool = false, _ items: [HomeItem]) -> some View {
        if !items.isEmpty {
            SectionHeader(title: title, note: note, highlighted: highlighted)
            rows(items)
        }
    }

    private func rows(_ items: [HomeItem]) -> some View {
        ForEach(items) { item in
            PostingRow(
                initials: item.hospital.initials,
                title: item.posting.title,
                hospitalLine: hospitalLine(item),
                badges: badges(item),
                when: whenText(item),
                isSample: app.feed.isSample,
                isSaved: app.saved.isSaved(item.id),
                saveLabel: app.saved.isSaved(item.id) ? "Saved. Tap to remove" : (item.isPool ? "Save talent pool" : "Save posting"),
                // The rounded title is already about 19.5 pt tall, the size of the CSS 1.25 line box (19.4 pt).
                // textStyle pads it from the plain font's height, which made each card ~0.9 pt taller than drawn.
                titleLineHeight: 1,
                onOpen: { app.router.push(.posting(id: item.id)) },
                onToggleSave: { app.toggleSaved(item.id) }
            )
            .padding(.bottom, 7)
        }
    }

    @ViewBuilder
    private func closedLink(_ sections: HomeSections) -> some View {
        if !sections.recentlyClosed.isEmpty {
            TextLink(title: Contract.fill(copy.recentlyClosedLink, ["n": sections.recentlyClosed.count]), style: .row) {
                showsClosed.toggle()
            }
            if showsClosed { closedRows(sections) }
        }
    }

    private func closedRows(_ sections: HomeSections) -> some View {
        ForEach(sections.recentlyClosed) { item in
            ClosedRow(
                title: item.posting.title,
                badge: Contract.fill(copy.closedOn, ["date": DateText.monthDay(item.posting.closesOn ?? "").uppercased()]),
                hospital: item.hospital.name,
                isSample: app.feed.isSample,
                onOpen: { app.router.push(.posting(id: item.id)) }
            )
            .padding(.bottom, 7)
        }
    }

    // MARK: Row text

    /// A stale hospital shows its own last-checked stamp. A talent pool with no date says so.
    private func hospitalLine(_ item: HomeItem) -> AttributedString {
        if item.state.stale || item.state.status == .unconfirmed {
            let stamp = Contract.fill(labels.lastChecked, ["when": DateText.monthDay(item.hospital.lastChecked.day)])
            return AttributedString(item.hospital.shortName + " · ") + Contract.bold(stamp)
        }
        if item.isPool, item.posting.closesOn == nil {
            return AttributedString(item.hospital.shortName + " · " + labels.poolNoClosing)
        }
        return AttributedString(item.hospital.name)
    }

    /// A talent pool is never given the yellow NEW badge or called a vacancy.
    private func badges(_ item: HomeItem) -> [PostingRow.BadgeItem] {
        if item.state.status == .unconfirmed {
            return [.init(text: (labels.statuses["unconfirmed"] ?? "").uppercased(), kind: .closed)]
        }
        if item.isPool {
            var out = [PostingRow.BadgeItem(text: labels.types[PostingType.talentPool.rawValue] ?? "", kind: .pool)]
            if item.isNew, let seen = item.posting.firstSeen {
                out.append(.init(text: Contract.fill(labels.added, ["date": DateText.monthDay(seen).uppercased()]), kind: .plain))
            }
            return out
        }
        if let days = item.state.daysLeft, item.isClosingSoon, days > 0 {
            return [.init(text: days == 1 ? labels.dayLeft : Contract.fill(labels.daysLeft, ["n": days]), kind: .soon)]
        }
        var out: [PostingRow.BadgeItem] = []
        if item.isNew { out.append(.init(text: labels.new, kind: .new)) }
        if item.posting.type == .unstated, let label = labels.types[PostingType.unstated.rawValue] {
            out.append(.init(text: label, kind: .plain))
        }
        return out
    }

    /// "Closes Fri, Dec 4" inside the closing-soon week, "Closes Dec 19 · 17 days left" otherwise.
    /// Day counts are hidden for a stale hospital, and the last day never reads "0 days left".
    private func whenText(_ item: HomeItem) -> AttributedString? {
        guard item.state.status == .open, let closes = item.posting.closesOn else { return nil }
        guard let days = item.state.daysLeft else {
            return Contract.bold(DateText.closes(closes, withWeekday: false))
        }
        if days == 0 {
            return Contract.bold(item.state.showTimeNotStated ? labels.closesToday : copy.closesToday)
        }
        if item.isClosingSoon {
            return Contract.bold(DateText.closes(closes, withWeekday: true))
        }
        let left = days == 1 ? copy.dayLeft : Contract.fill(copy.daysLeft, ["n": days])
        return Contract.bold(DateText.closes(closes, withWeekday: false)) + AttributedString(" · " + left)
    }

    // MARK: Nothing open

    private func emptyState(_ sections: HomeSections) -> some View {
        VStack(spacing: 0) {
            Image(.logo).resizable().scaledToFit().frame(width: 96, height: 96).accessibilityHidden(true)
            Text(copy.emptyTitle).textStyle(.heroTitle).multilineTextAlignment(.center).padding(.top, 12).padding(.bottom, 8)
            checkLine(sections)
            PrimaryButton(title: copy.emptyButton, leading: .bell) {
                app.router.push(.notificationPriming(savedPostingID: nil))
            }
            .padding(.top, 22)
            Text(copy.emptyNote).textStyle(.small).foregroundStyle(Theme.muted).padding(.top, 12)

            if !sections.recentlyClosed.isEmpty {
                SectionHeader(
                    title: copy.recentlyClosed,
                    note: Contract.fill(copy.recentlyClosedNote, ["n": sections.recentlyClosed.count, "days": copy.recentlyClosedDays])
                )
                .padding(.top, 30)
                closedRows(sections)
            }
        }
        .padding(.top, 44)
    }
}
