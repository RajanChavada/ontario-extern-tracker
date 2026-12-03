import Foundation
import Testing
@testable import ExternInsider

@Test func theBundledContractDecodesAndIsTheRepoFile() throws {
    let contract = Contract.shared
    let repo = try Repo.object("shared/contract.json")
    let pass = try #require(repo["pass"] as? [String: Any])
    let questions = try #require(repo["questions"] as? [String: Any])

    #expect(contract.pass.refundText == pass["refundText"] as? String)
    #expect(!contract.pass.refundText.isEmpty)
    #expect(contract.pass.appleProductId == pass["appleProductId"] as? String)
    #expect(contract.questions.label == questions["label"] as? String)
    #expect(contract.pass.benefits.count == 4)
    #expect(contract.questions.freeMax == 5 && contract.questions.minSetSize == 3)
    #expect(Set(contract.questions.categories.keys) == Set(QuestionCategory.allCases.map(\.rawValue)))
    #expect(contract.analytics.events.count == 6)
}

@Test func contractTemplatesFill() {
    #expect(Contract.fill("Apply on {host}", ["host": "sunnybrook.ca"]) == "Apply on sunnybrook.ca")
    #expect(Contract.fill("{n} DAYS LEFT", ["n": 2]) == "2 DAYS LEFT")
    #expect(Contract.shared.senderLine.contains(Contract.shared.brand.contactEmail))
}

nonisolated private struct StoreKitFile: Decodable {
    nonisolated struct Product: Decodable {
        let productID, displayPrice, type: String
    }
    let products: [Product]
}

@Test func theStoreKitFileMatchesTheContract() throws {
    let file = try JSONDecoder().decode(StoreKitFile.self, from: Fixture.data("Products", "storekit"))
    #expect(file.products.count == 1)
    let product = try #require(file.products.first)
    #expect(product.productID == Contract.shared.pass.appleProductId)
    #expect(product.type == "NonConsumable")
    let price = try #require(Decimal(string: product.displayPrice))
    #expect(price * 100 == Decimal(Contract.shared.pass.priceCents))
}
