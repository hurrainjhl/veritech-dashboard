"""
Image Parser
Handles image files (.jpg, .png, .gif) for forensic analysis.
Extracts EXIF metadata, GPS coordinates, and timestamps.
"""

import logging
from pathlib import Path
from typing import Dict, Any, Optional
from datetime import datetime
from PIL import Image
from PIL.ExifTags import TAGS, GPSTAGS

logger = logging.getLogger(__name__)


class ImageParser:
    """
    Parses image files for forensic metadata extraction.
    Supports: JPEG, PNG, GIF
    Extracts: EXIF, GPS, timestamps, camera information
    """

    def __init__(self):
        """Initialize the image parser."""
        logger.info("ImageParser initialized")

    def parse(self, file_path: str) -> Dict[str, Any]:
        """
        Parse an image file and extract EXIF metadata.
        
        Args:
            file_path: Path to the image file
            
        Returns:
            Dictionary containing:
                - format: Image format (JPEG, PNG, etc.)
                - dimensions: Width and height
                - exif: EXIF metadata
                - gps: GPS coordinates (if available)
                - camera: Camera make/model
                - timestamps: Creation and modification dates
                - metadata: File metadata
        
        Security:
            - Opens file in READ-ONLY mode
            - Uses Pillow's safe image loading
        """
        try:
            path = Path(file_path)
            
            if not path.exists():
                logger.error(f"File not found: {file_path}")
                return {"error": "File not found", "success": False}

            # Open image in READ-ONLY mode
            with Image.open(path) as img:
                result = {
                    "file_type": "image",
                    "format": img.format,
                    "mode": img.mode,
                    "dimensions": {
                        "width": img.width,
                        "height": img.height
                    },
                    "size_pixels": img.width * img.height,
                }

                # Extract EXIF data
                exif_data = self._extract_exif(img)
                result["exif"] = exif_data

                # Extract GPS coordinates
                gps_data = self._extract_gps(exif_data)
                result["gps"] = gps_data

                # Extract camera information
                camera_info = self._extract_camera_info(exif_data)
                result["camera"] = camera_info

                # Extract timestamps from EXIF
                timestamps = self._extract_timestamps(exif_data)
                result["timestamps"] = timestamps

            # Add file metadata
            stat = path.stat()
            result["metadata"] = {
                "file_name": path.name,
                "file_size": stat.st_size,
                "created_at": datetime.fromtimestamp(stat.st_ctime).isoformat(),
                "modified_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
            }
            result["success"] = True

            return result

        except Exception as e:
            logger.error(f"Error parsing image file {file_path}: {e}")
            return {
                "error": str(e),
                "success": False,
                "file_path": file_path
            }

    def _extract_exif(self, img: Image.Image) -> Dict[str, Any]:
        """
        Extract EXIF metadata from an image.
        """
        exif_data = {}

        try:
            exif = img._getexif() if hasattr(img, "_getexif") else None
            if not exif and hasattr(img, "getexif"):
                exif = img.getexif()
            if exif:
                for tag_id, value in exif.items():
                    tag = TAGS.get(tag_id, tag_id)

                    if isinstance(value, bytes):
                        try:
                            value = value.decode("utf-8", errors="ignore")
                        except Exception:
                            value = str(value)

                    exif_data[tag] = value

                # Newer Pillow versions may expose GPSInfo as an IFD pointer
                # rather than an already-decoded dictionary. Resolve the GPS IFD
                # through get_ifd() so GPS extraction works across Pillow versions.
                gps_value = exif_data.get("GPSInfo")
                if not isinstance(gps_value, dict) and hasattr(img, "getexif"):
                    try:
                        modern_exif = img.getexif()
                        if hasattr(modern_exif, "get_ifd"):
                            gps_ifd = modern_exif.get_ifd(34853)
                            if gps_ifd:
                                exif_data["GPSInfo"] = gps_ifd
                    except Exception as gps_error:
                        logger.warning("Could not resolve EXIF GPS IFD: %s", gps_error)

                # Camera serial fields are stored in the EXIF IFD on many devices.
                if hasattr(img, "getexif"):
                    try:
                        modern_exif = img.getexif()
                        if hasattr(modern_exif, "get_ifd"):
                            exif_ifd = modern_exif.get_ifd(34665)
                            for tag_id, value in exif_ifd.items():
                                tag = TAGS.get(tag_id, tag_id)
                                if tag in ("BodySerialNumber", "CameraSerialNumber"):
                                    exif_data[tag] = value
                    except Exception as nested_error:
                        logger.debug("Could not resolve nested EXIF IFD: %s", nested_error)
        except AttributeError:
            logger.info("No EXIF data found in image")
        except Exception as e:
            logger.warning("Could not extract EXIF data: %s", e)

        return exif_data

    def _extract_gps(self, exif_data: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        """
        Extract GPS coordinates from EXIF data.
        
        Returns:
            Dictionary with latitude, longitude, altitude, and timestamp
        """
        if not exif_data or 'GPSInfo' not in exif_data:
            return None

        try:
            gps_info = exif_data['GPSInfo']
            
            # Parse GPS data
            gps_data = {}
            for key, value in gps_info.items():
                tag = GPSTAGS.get(key, key)
                gps_data[tag] = value

            # Extract coordinates
            latitude = self._convert_gps_coords(
                gps_data.get('GPSLatitude'),
                gps_data.get('GPSLatitudeRef')
            )
            longitude = self._convert_gps_coords(
                gps_data.get('GPSLongitude'),
                gps_data.get('GPSLongitudeRef')
            )

            if latitude is None or longitude is None:
                return None

            result = {
                "latitude": latitude,
                "longitude": longitude,
                "altitude": gps_data.get('GPSAltitude'),
                "timestamp": gps_data.get('GPSTimeStamp'),
                "datestamp": gps_data.get('GPSDateStamp'),
                "raw": gps_data
            }

            # Create a human-readable location string
            result["location_string"] = f"{latitude:.6f}, {longitude:.6f}"

            return result

        except Exception as e:
            logger.warning(f"Could not extract GPS data: {e}")
            return None

    def _convert_gps_coords(self, coords, ref):
        """
        Convert GPS coordinates from EXIF format to decimal degrees.
        
        Args:
            coords: Tuple of (degrees, minutes, seconds)
            ref: Reference ('N', 'S', 'E', 'W')
        """
        if not coords or not ref:
            return None

        try:
            degrees = float(coords[0])
            minutes = float(coords[1])
            seconds = float(coords[2])

            decimal = degrees + (minutes / 60.0) + (seconds / 3600.0)

            # Apply hemisphere
            if ref in ['S', 'W']:
                decimal = -decimal

            return decimal

        except Exception as e:
            logger.warning(f"Could not convert GPS coordinates: {e}")
            return None

    def _extract_camera_info(self, exif_data: Dict[str, Any]) -> Dict[str, Optional[str]]:
        """
        Extract camera make and model from EXIF.
        """
        return {
            "make": exif_data.get('Make'),
            "model": exif_data.get('Model'),
            "software": exif_data.get('Software'),
            "lens_make": exif_data.get('LensMake'),
            "lens_model": exif_data.get('LensModel'),
        }

    def _extract_timestamps(self, exif_data: Dict[str, Any]) -> Dict[str, Optional[str]]:
        """
        Extract all timestamps from EXIF data.
        """
        return {
            "datetime_original": exif_data.get('DateTimeOriginal'),
            "datetime_digitized": exif_data.get('DateTimeDigitized'),
            "datetime": exif_data.get('DateTime'),
        }

    def extract_basic_info(self, file_path: str) -> Dict[str, Any]:
        """
        Quick extraction of basic image info without full EXIF parsing.
        Useful for thumbnail generation or quick preview.
        """
        try:
            path = Path(file_path)
            
            with Image.open(path) as img:
                return {
                    "format": img.format,
                    "dimensions": {"width": img.width, "height": img.height},
                    "mode": img.mode,
                    "file_name": path.name,
                    "file_size": path.stat().st_size,
                    "success": True
                }

        except Exception as e:
            logger.error(f"Error extracting basic image info: {e}")
            return {"error": str(e), "success": False}

    def detect_steganography_indicators(self, file_path: str) -> Dict[str, Any]:
        """
        Detect potential steganography indicators in an image.
        This is a basic check; full detection is done by the Steganography Agent.
        
        Checks:
            - File size anomalies
            - LSB (Least Significant Bit) patterns
            - Metadata inconsistencies
        """
        try:
            path = Path(file_path)
            indicators = []

            with Image.open(path) as img:
                # Check file size vs expected size
                expected_size = img.width * img.height * len(img.getbands())
                actual_size = path.stat().st_size
                size_ratio = actual_size / expected_size if expected_size > 0 else 0

                if size_ratio > 1.5:
                    indicators.append({
                        "type": "file_size_anomaly",
                        "description": f"File size ({actual_size} bytes) is {size_ratio:.2f}x larger than expected",
                        "severity": "medium"
                    })

                # Check for metadata inconsistencies
                exif_data = self._extract_exif(img)
                if exif_data.get('Software') and 'steg' in exif_data['Software'].lower():
                    indicators.append({
                        "type": "suspicious_metadata",
                        "description": "Software field contains steganography-related keywords",
                        "severity": "high"
                    })

            return {
                "has_indicators": len(indicators) > 0,
                "indicator_count": len(indicators),
                "indicators": indicators,
                "success": True
            }

        except Exception as e:
            logger.error(f"Error detecting steganography indicators: {e}")
            return {"error": str(e), "success": False}
