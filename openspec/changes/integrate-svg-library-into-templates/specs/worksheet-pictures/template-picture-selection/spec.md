# Spec Delta

## Purpose

Defines how a template author picks pictures for a Picture variable in the Template Builder: choosing categories, reviewing every drawing in them, and unticking drawings to exclude them from that template. Also defines how those choices show up in resolved questions.

## ADDED Requirements

### Requirement: Choosing a category shows all its drawings, ticked
The Picture variable editor SHALL list every library category. When an author chooses a category, the editor SHALL show every drawing in it as a thumbnail with its label, and every drawing SHALL start ticked.

#### Scenario: Choosing Animals
- **WHEN** an author ticks "Animals" on a Picture variable
- **THEN** all 23 animal drawings are shown as ticked thumbnails and the category reads "23 of 23"

#### Scenario: Select all and clear all
- **WHEN** the author presses "Clear all" and then "Select all" in a category grid
- **THEN** every drawing in that category is first unticked and then ticked again

### Requirement: Unticking a drawing excludes it from this template only
An author SHALL be able to untick any drawing in a chosen category. Unticked drawings SHALL be saved as exclusions on that Picture variable. The exclusions SHALL NOT affect any other Picture variable or template.

#### Scenario: Excluding the shark
- **WHEN** an author unticks `animals/shark` in template A and saves
- **THEN** template A's Picture variable stores the exclusion and the category reads "22 of 23"

#### Scenario: Other templates unaffected
- **WHEN** template B also uses Animals and has no exclusions
- **THEN** template B can still show the shark

### Requirement: Only ticked drawings are used
When a template is resolved, a Picture variable SHALL choose only from drawings that are both in its chosen categories and not excluded. The choice SHALL be made deterministically by seed.

#### Scenario: Excluded drawing never appears
- **WHEN** a template with Animals and `animals/shark` excluded is resolved with many different seeds
- **THEN** no resolved question shows the shark

#### Scenario: Several categories
- **WHEN** a Picture variable holds Fruits and Transport with some drawings unticked in each, and the template is resolved with many seeds
- **THEN** every question shows a ticked fruit or a ticked transport drawing

### Requirement: The same picture repeats within one question
Every Picture block that uses the same Picture variable within one resolved question SHALL show the same drawing.

#### Scenario: Addition with pictures
- **WHEN** a template shows "{{a}} pictures + {{b}} pictures" using one Picture variable twice
- **THEN** both groups show the same drawing

### Requirement: Templates with no usable pictures are rejected
Saving a template SHALL fail with an author-readable message in any of these cases:
- a Picture variable has no chosen category
- a chosen category has every drawing unticked
- any stored entry is not a known category, drawing or alias

#### Scenario: Empty picture variable
- **WHEN** an author saves a template whose Picture variable has no chosen category
- **THEN** the save fails with a message telling them to choose at least one picture category

#### Scenario: Every drawing unticked
- **WHEN** an author unticks all 11 fruits in a chosen Fruits category and saves
- **THEN** the save fails with a message naming the Fruits category as having no pictures left

### Requirement: Existing templates open unchanged
Templates and starters saved before this change, with old theme ids and no exclusions, SHALL open in the editor showing their choices. They SHALL resolve without the author editing them, using every drawing in the matching category or alias set.

#### Scenario: Opening a template that uses `vehicles`
- **WHEN** an author opens a template whose Picture variable holds `vehicles`
- **THEN** the editor shows the choice as the Transport drawings, all ticked, and the preview renders a transport drawing
