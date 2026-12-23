# Spec Delta

## Purpose

Compares what was read from a filled-in paper with its saved answer key, and separates how well the sheet was read from how well it was answered.

## ADDED Requirements

### Requirement: Every question is marked against the saved key
The system SHALL give each question one result: Correct, Wrong, Blank, or Check by hand. The key SHALL be the one saved with the paper.

#### Scenario: Right answer
- **WHEN** the saved answer is 7 and the reading is "07"
- **THEN** the result is Correct

#### Scenario: Nothing written
- **WHEN** a question has no reading
- **THEN** the result is Blank

### Requirement: Marking understands each kind of answer
The system SHALL accept the different ways the same answer can be written or read for options, several boxes, matching, ordering and True or False. It SHALL NOT accept a different answer.

#### Scenario: Option read as a letter or as its text
- **WHEN** the right option is C, "Circle", and the reading is "C", "c)" or "circle"
- **THEN** the result is Correct in each case

#### Scenario: Several boxes
- **WHEN** the saved answers are 3, 1 and 2 and the reading is "3, 1, 2"
- **THEN** the result is Correct

#### Scenario: Matching
- **WHEN** the saved matches are 1-B, 2-C, 3-A and the reading is "1→B, 2→C, 3→A"
- **THEN** the result is Correct

#### Scenario: Boxes in the wrong order
- **WHEN** the saved answers are 3, 1 and 2 and the reading is "1, 3, 2"
- **THEN** the result is Wrong

### Requirement: Open answers are left to a person
Drawings, patterns the child makes up, and readings the reader called unclear SHALL be marked Check by hand, and the superadmin SHALL be able to set Correct or Wrong.

#### Scenario: Own pattern
- **WHEN** the question asks the child to make their own pattern
- **THEN** the result is Check by hand until the superadmin decides

### Requirement: Readings can be confirmed or corrected
The superadmin SHALL be able to confirm that a reading is what was written, or enter what was really written. The original reading SHALL always be kept and shown. A correction SHALL be marked again against the key.

#### Scenario: Misread digit
- **WHEN** Gemma read 1 and the superadmin enters 7, which is the saved answer
- **THEN** the reading counts as misread and the question becomes Correct

### Requirement: Two separate scores are shown
The system SHALL show reading accuracy, counted only over questions the superadmin has confirmed or corrected, separately from marks. It SHALL show how many are still unchecked.

#### Scenario: Wrong answer read correctly
- **WHEN** the tester writes a wrong answer on purpose and confirms that it was read correctly
- **THEN** reading accuracy counts it as right and the marks count it as wrong

### Requirement: Results are kept
The system SHALL save each test with its paper, model, time, readings, corrections and results. It SHALL NOT save the uploaded images. The superadmin SHALL be able to reopen and delete tests.

#### Scenario: Comparing two runs
- **WHEN** the same sheet is tested twice
- **THEN** both results are listed with their scores and dates
