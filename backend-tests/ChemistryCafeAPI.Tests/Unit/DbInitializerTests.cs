using ChemistryCafeAPI.Models;
using ChemistryCafeAPI.SeedData;
using Microsoft.EntityFrameworkCore;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace ChemistryCafeAPI.Tests
{
    [TestClass]
    public class DbInitializerTests
    {
        [TestMethod]
        public void Seed_CreatesVerifiedVersionForEverySeededMechanism()
        {
            var options = new DbContextOptionsBuilder<ChemistryDbContext>()
                .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
                .Options;

            using var context = new ChemistryDbContext(options);

            DbInitializer.Seed(context);

            var families = context.Families
                .Include(f => f.Versions)
                .Include(f => f.Mechanisms)
                .ToList();

            Assert.IsTrue(families.Count > 0, "Expected at least one seeded family.");

            var verifiedVersions = context.VerifiedMechanismVersions.ToList();

            int totalEditableMechanisms = 0;
            foreach (var family in families)
            {
                Assert.IsNotNull(family.CurrentVersionId, $"Family '{family.Name}' should have a CurrentVersionId.");

                var editableMechanisms = family.Mechanisms
                    .Where(m => m.FamilyVersionId == family.CurrentVersionId)
                    .ToList();

                totalEditableMechanisms += editableMechanisms.Count;

                foreach (var mech in editableMechanisms)
                {
                    Assert.IsTrue(mech.Verified, $"Seeded mechanism '{mech.Name}' should be marked Verified.");
                    Assert.IsNotNull(mech.VerifiedDate);
                    Assert.AreEqual("NCAR", mech.VerifiedBy);

                    var match = verifiedVersions.SingleOrDefault(v =>
                        v.FamilyId == family.Id && v.SourceMechanismId == mech.Id);

                    Assert.IsNotNull(match, $"Expected a VerifiedMechanismVersion for '{mech.Name}'.");
                    Assert.AreNotEqual(family.CurrentVersionId, match.FamilyVersionId,
                        "Verified version should reference a distinct frozen FamilyVersion snapshot.");
                    Assert.AreNotEqual(mech.Id, match.MechanismId,
                        "Verified version should reference a distinct frozen Mechanism copy.");
                    Assert.IsFalse(match.IsDeprecated);
                    Assert.IsFalse(match.IsArchived);

                    var frozenMech = family.Mechanisms.SingleOrDefault(m => m.Id == match.MechanismId);
                    Assert.IsNotNull(frozenMech);
                    Assert.AreEqual(mech.Id, frozenMech.SourceObjectId);
                }
            }

            Assert.IsTrue(totalEditableMechanisms > 0, "Expected at least one seeded mechanism.");
            Assert.AreEqual(totalEditableMechanisms, verifiedVersions.Count);

            // Idempotency: calling Seed again should not duplicate anything
            DbInitializer.Seed(context);
            Assert.AreEqual(totalEditableMechanisms, context.VerifiedMechanismVersions.Count());
        }
    }
}
