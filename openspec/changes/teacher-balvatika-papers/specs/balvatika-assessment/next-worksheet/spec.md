# Spec Delta

## Purpose

Gives each child a worksheet on the levels they have not yet learned, and uses it to decide what comes next.

## ADDED Requirements

### Requirement: The worksheet targets the weakest levels
After a confirmed result, the system SHALL offer a worksheet with 5 questions from each of up to 2 levels: the lowest levels that are Not yet and whose earlier needed levels on the paper are Secure.

#### Scenario: A needed level is also wrong
- **WHEN** level 20 and level 24 are Not yet, and level 24 builds on level 20
- **THEN** the worksheet covers level 20 and not level 24

#### Scenario: Everything right
- **WHEN** all levels on the paper are Secure
- **THEN** the worksheet covers the next level

### Requirement: The teacher can change the worksheet
The teacher SHALL be able to change the levels and questions before printing. The child's name SHALL be printed on it.

#### Scenario: Teacher adds a level
- **WHEN** the teacher adds level 26 before saving
- **THEN** the printed worksheet includes it

### Requirement: A worksheet continues the loop
A worksheet SHALL be scanned, checked and confirmed like a diagnostic paper, and SHALL lead to the next worksheet.

#### Scenario: Level learned
- **WHEN** a child gets 5 of 5 on level 24 and the teacher confirms
- **THEN** level 24 is Secure and the next worksheet covers another level

### Requirement: Progress is visible
The system SHALL show, for each child, every Balvatika level as Secure, Not yet or Not tested, from their confirmed results, with the newest result deciding.

#### Scenario: Level improved
- **WHEN** level 24 was Not yet in the diagnostic and Secure in a later worksheet
- **THEN** it is shown as Secure
