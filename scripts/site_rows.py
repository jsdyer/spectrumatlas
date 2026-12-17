"""Strict reader for ISED Site_Data_Extract_FX.csv, shared with Spectrum Atlas."""
import csv
from datetime import date
import re


# Reviewed ISED fields A–BI. Fail on renamed, duplicated or reordered columns.
SITE_HEADER = """
upload_date* licence_number reference_number subservice_id* licence_category* area_id*
area_name* account_number* licensee_name* contact_name business_telephone email_address
location station_type technology cell_id physical_id province_code latitude longitude
site_type structure_height structure_type date_last_changed record_id tx_frequency
rx_frequency tx_radio_model_number rx_radio_model_number tx_radio_manufacturer_code
rx_radio_manufacturer_code tx_certification_no rx_certification_no bandwidth class_emission
tx_power downlink_allocation tx_ant_type rx_ant_type tx_number_antennas rx_number_antennas
tx_ant_model_no rx_ant_model_no tx_ant_manufacturer rx_ant_manufacturer tx_ant_height
rx_ant_height tx_ant_omni_indicator rx_ant_omni_indicator tx_ant_horiz_beamwidth
rx_ant_horiz_beamwidth tx_ant_vert_beamwidth rx_ant_vert_beamwidth tx_ant_azimuth
rx_ant_azimuth tx_ant_elevation_angle rx_ant_elevation_angle tx_ant_gain rx_ant_gain
tx_line_loss rx_line_loss
""".split()
NUMBER = re.compile(r'[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[Ee][+-]?[0-9]+)?')


def guard_header(header):
    if list(header) != SITE_HEADER:
        raise ValueError('Review terrestrial file schema (expected 61 ISED fields in order)')


def recover_site(line, header):
    """Repair only the observed inner quotes in a fully delimited site record."""
    line = line.rstrip('\r\n')
    if (len(header) != 61 or not line.startswith('"')
            or not line.endswith('"') or '\n' in line or '\r' in line):
        return None
    fields = line[1:-1].split('","')
    if len(fields) != 61 or not fields[25].strip():
        return None
    allowed = {'location', 'tx_ant_model_no', 'rx_ant_model_no',
               'tx_ant_manufacturer', 'rx_ant_manufacturer'}
    extra = 0
    for i, value in enumerate(fields):
        if '"' not in value:
            continue
        # A text field can carry an additional opening quote and optionally
        # a closing one. Every surplus CSV column must be accounted for here.
        text = value[1:].removesuffix('"')
        if (header[i] not in allowed or not value.startswith('"')
                or '"' in text or ',' not in text or not text.strip(' ,')):
            return None
        extra += text.count(',')
        fields[i] = text
    # Every surplus column must be explained by a comma inside those fields.
    if not extra or 61 + extra != len(next(csv.reader([line]))):
        return None
    return fields


def validate_site(row, provinces, line):
    if len(row) != len(SITE_HEADER):
        raise ValueError(f'Unexpected terrestrial column count at line {line}')
    if row[13].strip() == '#N/A' and not any(s.strip() for s in row[14:]):
        # No station details. Count as an explicit exclusion in the caller.
        return
    if row[17].strip() not in provinces or not row[24].strip():
        raise ValueError(f'Invalid terrestrial region or record ID at line {line}')
    try:
        date.fromisoformat(row[23].strip())
    except ValueError:
        raise ValueError(f'Invalid terrestrial change date at line {line}') from None
    lat, lon = row[18].strip(), row[19].strip()
    if not (NUMBER.fullmatch(lat) and NUMBER.fullmatch(lon)
            and 40 <= float(lat) <= 84 and -142 <= float(lon) <= -50):
        raise ValueError(f'Review terrestrial coordinates at line {line}')
    tx, rx = row[25].strip(), row[26].strip()
    if not tx and not rx:
        raise ValueError(f'Missing terrestrial TX and RX at line {line}')
    for frequency in (tx, rx):
        if frequency and not (NUMBER.fullmatch(frequency) and 0 < float(frequency) < 300000):
            raise ValueError(f'Review terrestrial frequency at line {line}')


def site_rows(source, header, provinces, stats):
    """Reject ambiguous rows. Keep ordinary multiline and escaped CSV fields."""
    guard_header(header)
    stats.update(source_rows=0, recovered_width=0)
    line = ''
    def tracked():
        nonlocal line
        for line in source:
            yield line

    reader = csv.reader(tracked(), strict=True)
    while True:
        previous = reader.line_num
        try:
            row = next(reader)
        except StopIteration:
            return
        except csv.Error:
            # Review only a single physical line with the known extra quotes.
            row = recover_site(line, header) if reader.line_num == previous + 1 else None
            if row is None:
                raise ValueError(f'Unrecognized terrestrial quoting at line {previous + 2}') from None
            stats['recovered_width'] += 1
        validate_site(row, provinces, previous + 2)
        stats['source_rows'] += 1
        yield row
